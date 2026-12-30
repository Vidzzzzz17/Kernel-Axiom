#define _WIN32_WINNT 0x0A00
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <userenv.h>
#include <aclapi.h>
#include <filesystem>
#include <iostream>
#include <string>
#include <vector>
#include <cstdlib>

#pragma comment(lib, "userenv.lib")
#pragma comment(lib, "advapi32.lib")
namespace fs = std::filesystem;

static std::wstring quote(const std::wstring& value) {
  std::wstring out = L"\"";
  size_t slashes = 0;
  for (wchar_t ch : value) {
    if (ch == L'\\') { ++slashes; continue; }
    if (ch == L'"') { out.append(slashes * 2 + 1, L'\\'); out += ch; slashes = 0; continue; }
    out.append(slashes, L'\\'); slashes = 0; out += ch;
  }
  out.append(slashes * 2, L'\\');
  out += L'"';
  return out;
}

static bool grantPath(const fs::path& path, PSID sid, DWORD permissions, DWORD inheritance) {
  PACL oldDacl = nullptr, newDacl = nullptr;
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  DWORD status = GetNamedSecurityInfoW(const_cast<LPWSTR>(path.c_str()), SE_FILE_OBJECT,
    DACL_SECURITY_INFORMATION, nullptr, nullptr, &oldDacl, nullptr, &descriptor);
  if (status != ERROR_SUCCESS) return false;
  EXPLICIT_ACCESSW entry{};
  entry.grfAccessPermissions = permissions;
  entry.grfAccessMode = GRANT_ACCESS;
  entry.grfInheritance = inheritance;
  entry.Trustee.TrusteeForm = TRUSTEE_IS_SID;
  entry.Trustee.TrusteeType = TRUSTEE_IS_UNKNOWN;
  entry.Trustee.ptstrName = static_cast<LPWSTR>(sid);
  status = SetEntriesInAclW(1, &entry, oldDacl, &newDacl);
  if (status == ERROR_SUCCESS) {
    status = SetNamedSecurityInfoW(const_cast<LPWSTR>(path.c_str()), SE_FILE_OBJECT,
      DACL_SECURITY_INFORMATION, nullptr, nullptr, newDacl, nullptr);
  }
  if (newDacl) LocalFree(newDacl);
  if (descriptor) LocalFree(descriptor);
  return status == ERROR_SUCCESS;
}


static bool startsWithPath(const std::wstring& candidate, const std::wstring& root) {
  if (candidate.size() < root.size()) return false;
  if (CompareStringOrdinal(candidate.c_str(), static_cast<int>(root.size()), root.c_str(), static_cast<int>(root.size()), TRUE) != CSTR_EQUAL) return false;
  return candidate.size() == root.size() || candidate[root.size()] == L'\\' || candidate[root.size()] == L'/';
}
static bool isPlatformRuntimePath(const fs::path& value) {
  const std::wstring candidate = fs::absolute(value).lexically_normal().wstring();
  const wchar_t* names[] = { L"SystemRoot", L"ProgramFiles", L"ProgramFiles(x86)" };
  for (const wchar_t* name : names) {
    DWORD size = GetEnvironmentVariableW(name, nullptr, 0);
    if (!size) continue;
    std::vector<wchar_t> buffer(size);
    if (!GetEnvironmentVariableW(name, buffer.data(), size)) continue;
    const std::wstring root = fs::path(buffer.data()).lexically_normal().wstring();
    if (startsWithPath(candidate, root)) return true;
  }
  return false;
}

static void removeSidAccess(const fs::path& path, PSID sid) {
  PACL oldDacl = nullptr;
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (GetNamedSecurityInfoW(const_cast<LPWSTR>(path.c_str()), SE_FILE_OBJECT,
      DACL_SECURITY_INFORMATION, nullptr, nullptr, &oldDacl, nullptr, &descriptor) != ERROR_SUCCESS) return;
  if (!oldDacl) { if (descriptor) LocalFree(descriptor); return; }
  ACL_SIZE_INFORMATION info{};
  if (!GetAclInformation(oldDacl, &info, sizeof(info), AclSizeInformation)) { LocalFree(descriptor); return; }
  std::vector<BYTE> storage(oldDacl->AclSize + 1024);
  PACL replacement = reinterpret_cast<PACL>(storage.data());
  if (!InitializeAcl(replacement, static_cast<DWORD>(storage.size()), ACL_REVISION)) { LocalFree(descriptor); return; }
  for (DWORD i = 0; i < info.AceCount; ++i) {
    LPVOID rawAce = nullptr;
    if (!GetAce(oldDacl, i, &rawAce)) continue;
    auto header = static_cast<ACE_HEADER*>(rawAce);
    bool ours = false;
    if (header->AceType == ACCESS_ALLOWED_ACE_TYPE) {
      auto ace = static_cast<ACCESS_ALLOWED_ACE*>(rawAce);
      ours = EqualSid(static_cast<PSID>(&ace->SidStart), sid) != FALSE;
    }
    if (!ours) AddAce(replacement, ACL_REVISION, MAXDWORD, rawAce, header->AceSize);
  }
  SetNamedSecurityInfoW(const_cast<LPWSTR>(path.c_str()), SE_FILE_OBJECT,
    DACL_SECURITY_INFORMATION, nullptr, nullptr, replacement, nullptr);
  LocalFree(descriptor);
}

struct ProfileCleanup {
  std::wstring name;
  PSID sid = nullptr;
  std::vector<fs::path> aclPaths;
  ~ProfileCleanup() {
    for (auto it = aclPaths.rbegin(); it != aclPaths.rend(); ++it) removeSidAccess(*it, sid);
    DeleteAppContainerProfile(name.c_str());
    if (sid) FreeSid(sid);
  }
};

static bool grantStageTree(const fs::path& root, PSID sid) {
  const DWORD inherit = OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE;
  if (!grantPath(root, sid, FILE_ALL_ACCESS, inherit)) return false;
  std::error_code ec;
  for (fs::recursive_directory_iterator it(root, fs::directory_options::none, ec), end;
       it != end && !ec; it.increment(ec)) {
    const DWORD attrs = GetFileAttributesW(it->path().c_str());
    if (attrs == INVALID_FILE_ATTRIBUTES || (attrs & FILE_ATTRIBUTE_REPARSE_POINT)) return false;
    const DWORD inheritance = fs::is_directory(it->path(), ec) ? inherit : NO_INHERITANCE;
    if (ec || !grantPath(it->path(), sid, FILE_ALL_ACCESS, inheritance)) return false;
  }
  return !ec;
}


static bool grantRuntimeTree(const fs::path& root, PSID sid, std::vector<fs::path>& cleanupPaths) {
  const DWORD directoryRights = FILE_LIST_DIRECTORY | FILE_TRAVERSE | FILE_READ_ATTRIBUTES;
  if (!grantPath(root, sid, directoryRights, CONTAINER_INHERIT_ACE)) return false;
  cleanupPaths.push_back(root);
  std::error_code ec;
  size_t entries = 0;
  for (fs::recursive_directory_iterator it(root, fs::directory_options::none, ec), end;
       it != end && !ec; it.increment(ec)) {
    if (++entries > 100000) return false;
    const DWORD attrs = GetFileAttributesW(it->path().c_str());
    if (attrs == INVALID_FILE_ATTRIBUTES || (attrs & FILE_ATTRIBUTE_REPARSE_POINT)) return false;
    if (attrs & FILE_ATTRIBUTE_DIRECTORY) {
      if (!grantPath(it->path(), sid, directoryRights, CONTAINER_INHERIT_ACE)) return false;
    } else if (!grantPath(it->path(), sid, FILE_GENERIC_READ | FILE_GENERIC_EXECUTE, NO_INHERITANCE)) {
      return false;
    }
    cleanupPaths.push_back(it->path());
  }
  return !ec;
}

int wmain(int argc, wchar_t** argv) {
  if (argc == 3 && std::wstring(argv[1]) == L"--cancel") {
    const std::wstring eventName = L"Local\\KernelAxiomCancel-" + std::wstring(argv[2]);
    for (int attempt = 0; attempt < 50; ++attempt) {
      HANDLE eventHandle = OpenEventW(EVENT_MODIFY_STATE, FALSE, eventName.c_str());
      if (eventHandle) { const BOOL signaled = SetEvent(eventHandle); CloseHandle(eventHandle); return signaled ? 0 : 1; }
      Sleep(100);
    }
    return 1;
  }
  if (argc < 7 || std::wstring(argv[1]) != L"--run") {
    std::wcerr << L"Usage: kernel-appcontainer.exe --run <profile> <workspace> <timeout-ms> <parent-pid> <executable> [args...]\n";
    return 125;
  }
  const std::wstring profile = argv[2];
  const fs::path workspace = fs::absolute(argv[3]);
  wchar_t* timeoutEnd = nullptr;
  const unsigned long timeout = wcstoul(argv[4], &timeoutEnd, 10);
  wchar_t* parentEnd = nullptr;
  const unsigned long parentPid = wcstoul(argv[5], &parentEnd, 10);
  if (!timeoutEnd || *timeoutEnd || timeout < 1 || timeout > 300000 ||
      !parentEnd || *parentEnd || parentPid == 0 || !fs::is_directory(workspace)) {
    std::wcerr << L"Invalid workspace, timeout, or parent process identifier.\n";
    return 125;
  }

  PSID appSid = nullptr;
  HRESULT hr = CreateAppContainerProfile(profile.c_str(), L"Kernel Axiom Execution",
    L"Isolated execution with no declared capabilities", nullptr, 0, &appSid);
  if (FAILED(hr)) {
    if (hr != HRESULT_FROM_WIN32(ERROR_ALREADY_EXISTS)) {
      std::wcerr << L"Unable to create AppContainer profile: " << std::hex << hr << L"\n";
      return 125;
    }
    hr = DeriveAppContainerSidFromAppContainerName(profile.c_str(), &appSid);
    if (FAILED(hr)) {
      std::wcerr << L"Unable to derive AppContainer SID: " << std::hex << hr << L"\n";
      return 125;
    }
  }
  ProfileCleanup cleanup{ profile, appSid, {} };

  bool secured = grantStageTree(workspace, appSid);
  if (secured) {
    secured = grantPath(workspace.parent_path(), appSid, FILE_TRAVERSE | FILE_READ_ATTRIBUTES, NO_INHERITANCE);
    if (secured) cleanup.aclPaths.push_back(workspace.parent_path());
  }
  if (!secured) {
    std::wcerr << L"Unable to grant AppContainer access to staged workspace.\n";
    return 125;
  }

  std::vector<wchar_t> resolvedBuffer(32768);
  const DWORD resolvedLength = SearchPathW(nullptr, argv[6], L".exe",
    static_cast<DWORD>(resolvedBuffer.size()), resolvedBuffer.data(), nullptr);
  if (!resolvedLength || resolvedLength >= resolvedBuffer.size()) {
    std::wcerr << L"Unable to resolve executable: " << GetLastError() << L"\n";
    return 125;
  }
  const fs::path executable(resolvedBuffer.data());
  if (!isPlatformRuntimePath(executable)) {
    if (!grantPath(executable, appSid, FILE_GENERIC_READ | FILE_GENERIC_EXECUTE, NO_INHERITANCE)) {
      std::wcerr << L"Unable to grant executable read access.\n";
      return 125;
    }
    cleanup.aclPaths.push_back(executable);
    if (!grantPath(executable.parent_path(), appSid, FILE_TRAVERSE | FILE_READ_ATTRIBUTES, NO_INHERITANCE)) {
      std::wcerr << L"Unable to grant executable path traversal.\n";
      return 125;
    }
    cleanup.aclPaths.push_back(executable.parent_path());

    const std::wstring executableName = executable.filename().wstring();
    if (executableName.size() >= 6 && CompareStringOrdinal(executableName.c_str(), 6, L"python", 6, TRUE) == CSTR_EQUAL) {
      if (!grantRuntimeTree(executable.parent_path(), appSid, cleanup.aclPaths)) {
        std::wcerr << L"Unable to grant read-only access to the Python runtime tree.\n";
        return 125;
      }
    } else {
      // Permit adjacent runtime DLLs without granting access to the surrounding user profile.
      std::error_code runtimeError;
      for (fs::directory_iterator it(executable.parent_path(), runtimeError), end;
           it != end && !runtimeError; it.increment(runtimeError)) {
        const DWORD attrs = GetFileAttributesW(it->path().c_str());
        if (attrs != INVALID_FILE_ATTRIBUTES && !(attrs & FILE_ATTRIBUTE_DIRECTORY) &&
            !(attrs & FILE_ATTRIBUTE_REPARSE_POINT)) {
          if (!grantPath(it->path(), appSid, FILE_GENERIC_READ | FILE_GENERIC_EXECUTE, NO_INHERITANCE)) {
            std::wcerr << L"Unable to grant runtime dependency access.\n";
            return 125;
          }
          cleanup.aclPaths.push_back(it->path());
        }
      }
      if (runtimeError) {
        std::wcerr << L"Unable to inspect executable runtime directory.\n";
        return 125;
      }
    }
  }

  HANDLE parentProcess = OpenProcess(SYNCHRONIZE, FALSE, parentPid);
  if (!parentProcess) {
    std::wcerr << L"Unable to monitor Electron parent process.\n";
    return 125;
  }
  const std::wstring cancelName = L"Local\\KernelAxiomCancel-" + profile;
  HANDLE cancelEvent = CreateEventW(nullptr, TRUE, FALSE, cancelName.c_str());
  if (!cancelEvent) { std::wcerr << L"Unable to create cancellation event.\\n"; CloseHandle(parentProcess); return 125; }

  std::wstring command = quote(executable.wstring());
  // cmd.exe parses /c as a raw command string, not as CRT argv. Keep the
  // switches unquoted and use /s's outer quote pair without CRT escaping.
  // This changes only argument serialization, never the AppContainer grants.
  if (argc == 11 && _wcsicmp(executable.filename().c_str(), L"cmd.exe") == 0 &&
      _wcsicmp(argv[7], L"/d") == 0 && _wcsicmp(argv[8], L"/s") == 0 &&
      _wcsicmp(argv[9], L"/c") == 0) {
    command += L" /d /s /c \"" + std::wstring(argv[10]) + L"\"";
  } else {
    for (int i = 7; i < argc; ++i) command += L" " + quote(argv[i]);
  }
  std::vector<wchar_t> mutableCommand(command.begin(), command.end());
  mutableCommand.push_back(L'\0');

  SECURITY_CAPABILITIES capabilities{};
  capabilities.AppContainerSid = appSid;
  capabilities.CapabilityCount = 0;
  capabilities.Capabilities = nullptr;

  SIZE_T attributeBytes = 0;
  InitializeProcThreadAttributeList(nullptr, 2, 0, &attributeBytes);
  std::vector<BYTE> attributeStorage(attributeBytes);
  auto attributes = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(attributeStorage.data());
  if (!InitializeProcThreadAttributeList(attributes, 2, 0, &attributeBytes)) {
    std::wcerr << L"Unable to initialize process attributes.\n";
    CloseHandle(cancelEvent);
    CloseHandle(parentProcess);
    return 125;
  }

  HANDLE inherited[3] = {
    GetStdHandle(STD_INPUT_HANDLE), GetStdHandle(STD_OUTPUT_HANDLE), GetStdHandle(STD_ERROR_HANDLE)
  };
  const BOOL capsOk = UpdateProcThreadAttribute(attributes, 0,
    PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES, &capabilities, sizeof(capabilities), nullptr, nullptr);
  const BOOL handlesOk = UpdateProcThreadAttribute(attributes, 0,
    PROC_THREAD_ATTRIBUTE_HANDLE_LIST, inherited, sizeof(inherited), nullptr, nullptr);
  if (!capsOk || !handlesOk) {
    std::wcerr << L"Unable to configure restricted process attributes.\n";
    DeleteProcThreadAttributeList(attributes);
    CloseHandle(cancelEvent);
    CloseHandle(parentProcess);
    return 125;
  }

  STARTUPINFOEXW startup{};
  startup.StartupInfo.cb = sizeof(startup);
  startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
  startup.StartupInfo.hStdInput = inherited[0];
  startup.StartupInfo.hStdOutput = inherited[1];
  startup.StartupInfo.hStdError = inherited[2];
  startup.lpAttributeList = attributes;

  PROCESS_INFORMATION process{};
  const std::wstring cwd = workspace.wstring();
  const BOOL created = CreateProcessW(executable.c_str(), mutableCommand.data(), nullptr, nullptr, TRUE,
    EXTENDED_STARTUPINFO_PRESENT | CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT,
    nullptr, cwd.c_str(), &startup.StartupInfo, &process);
  DeleteProcThreadAttributeList(attributes);
  if (!created) {
    std::wcerr << L"AppContainer process creation failed: " << GetLastError() << L"\n";
    CloseHandle(cancelEvent);
    CloseHandle(parentProcess);
    return 125;
  }

  HANDLE job = CreateJobObjectW(nullptr, nullptr);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE |
    JOB_OBJECT_LIMIT_ACTIVE_PROCESS | JOB_OBJECT_LIMIT_PROCESS_MEMORY | JOB_OBJECT_LIMIT_JOB_MEMORY;
  limits.BasicLimitInformation.ActiveProcessLimit = 64;
  limits.ProcessMemoryLimit = static_cast<SIZE_T>(1024) * 1024 * 1024;
  limits.JobMemoryLimit = static_cast<SIZE_T>(2) * 1024 * 1024 * 1024;
  if (!job || !SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits)) ||
      !AssignProcessToJobObject(job, process.hProcess)) {
    std::wcerr << L"Unable to apply process-tree job limits: " << GetLastError() << L"\n";
    TerminateProcess(process.hProcess, 125);
    if (job) CloseHandle(job);
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    CloseHandle(cancelEvent);
    CloseHandle(parentProcess);
    return 125;
  }
  if (ResumeThread(process.hThread) == static_cast<DWORD>(-1)) {
    std::wcerr << L"Unable to resume isolated process: " << GetLastError() << L"\n";
    TerminateJobObject(job, 125);
    CloseHandle(job);
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    CloseHandle(cancelEvent);
    CloseHandle(parentProcess);
    return 125;
  }

  HANDLE waits[3] = { process.hProcess, parentProcess, cancelEvent };
  const DWORD wait = WaitForMultipleObjects(3, waits, FALSE, timeout);
  DWORD exitCode = 125;
  if (wait == WAIT_OBJECT_0) {
    if (!GetExitCodeProcess(process.hProcess, &exitCode)) exitCode = 125;
  } else if (wait == WAIT_TIMEOUT) {
    std::wcerr << L"Isolated process timed out; terminating its Job Object.\n";
    TerminateJobObject(job, 124);
    WaitForSingleObject(process.hProcess, INFINITE);
    exitCode = 124;
  } else if (wait == WAIT_OBJECT_0 + 1) {
    std::wcerr << L"Electron exited; terminating isolated process tree.\n";
    TerminateJobObject(job, 125);
    WaitForSingleObject(process.hProcess, INFINITE);
    std::error_code ignored;
    fs::remove_all(workspace.parent_path(), ignored);
  } else if (wait == WAIT_OBJECT_0 + 2) {
    std::wcerr << L"Task cancellation requested; terminating isolated process tree.\n";
    TerminateJobObject(job, 125);
    WaitForSingleObject(process.hProcess, INFINITE);
  } else {
    std::wcerr << L"Waiting for isolated process failed: " << GetLastError() << L"\n";
    TerminateJobObject(job, 125);
  }

  CloseHandle(process.hThread);
  CloseHandle(process.hProcess);
  CloseHandle(job);
  CloseHandle(cancelEvent);
  CloseHandle(parentProcess);
  return static_cast<int>(exitCode);
}