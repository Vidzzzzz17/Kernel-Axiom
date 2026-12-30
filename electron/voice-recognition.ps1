# Local Windows speech: one explicitly requested utterance at a time.
# Warm recognizer/grammars may remain in memory; audio input is detached before
# each result. No network service, background listening, or recording file.
param([switch]$SelfTest, [switch]$Worker)
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$engine = $null
$speaker = $null
$selfTestIndex = 0

function Initialize-Recognizer {
  Add-Type -AssemblyName System.Speech
  $recognizers = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.Name -like 'en-*' })
  if ($recognizers.Count -eq 0) { return }
  $preferred = @($recognizers | Where-Object {$_.Culture.Name -eq [System.Globalization.CultureInfo]::CurrentUICulture.Name})
  $info = if ($preferred.Count -gt 0) { $preferred[0] } else { $recognizers[0] }
  $script:engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($info)
  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(5)
  $engine.BabbleTimeout = [TimeSpan]::FromSeconds(3)
  $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(450)
  $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(700)
  $builder = New-Object System.Speech.Recognition.GrammarBuilder
  $builder.Culture = $info.Culture
  $choices = New-Object System.Speech.Recognition.Choices
  $choices.Add([string[]]@('stop axiom','stop task','cancel task','stop listening'))
  $builder.Append($choices)
  $engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($builder))
  if ($SelfTest) {
    # CI-only synthetic speech input; this switch is never passed by the app.
    $script:speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $voice = @($speaker.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1)
    if ($voice.Count -eq 0) { $speaker.Dispose(); $script:speaker = $null; return }
    $speaker.SelectVoice($voice[0].VoiceInfo.Name)
  } else {
    $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  }
  # No SetInputToDefaultAudioDevice here. Warm initialization never opens a mic.
}
function Invoke-Recognition {
  if (!$engine -or ($SelfTest -and !$speaker)) { return @{status='unavailable'; text=''; confidence=0} }
  $stream = $null
  try {
    if ($SelfTest) {
      $stream = New-Object System.IO.MemoryStream
      $speaker.SetOutputToWaveStream($stream)
      $phrase = @('stop task','cancel task','stop axiom')[$script:selfTestIndex % 3]
      $script:selfTestIndex++
      try { $speaker.Speak($phrase) }
      finally { $speaker.SetOutputToNull() }
      $stream.Position = 0
      $engine.SetInputToWaveStream($stream)
    } else {
      # This only runs in response to one valid, explicit recognize request.
      $engine.SetInputToDefaultAudioDevice()
    }
    $recognized = $engine.Recognize([TimeSpan]::FromSeconds(5))
    if ($null -ne $recognized -and $recognized.Text) {
      return @{status='recognized'; text=$recognized.Text; confidence=[double]$recognized.Confidence}
    }
    return @{status='empty'; text=''; confidence=0}
  } finally {
    # Release the input before returning a result or accepting a new request.
    # If detaching fails, let the error terminate the worker; never keep a mic open.
    try { $engine.SetInputToNull() }
    finally { if ($stream) { $stream.Dispose() } }
  }
}

try {
  Initialize-Recognizer
  if (!$Worker) {
    Invoke-Recognition | ConvertTo-Json -Compress
  } else {
    while ($null -ne ($line = [Console]::In.ReadLine())) {
      $id = $null
      try {
        if ($line.Length -gt 512) { throw 'Invalid voice request.' }
        $envelope = $line | ConvertFrom-Json
        $id = $envelope.id
        if ($id -notmatch '^[a-f0-9-]{36}$' -or $envelope.request.action -ne 'recognize') { throw 'Invalid voice request.' }
        $payload = Invoke-Recognition | ConvertTo-Json -Compress
        [Console]::WriteLine((@{id=$id;payload=$payload} | ConvertTo-Json -Compress))
      } catch {
        [Console]::WriteLine((@{id=$id;error='Local speech recognition failed.'} | ConvertTo-Json -Compress))
        if ($SelfTest) { [Console]::Error.WriteLine($_.Exception.Message) }
        break
      } finally {
        $line=$null; $envelope=$null; $payload=$null
      }
    }
  }
} catch {
  if (!$Worker) { @{status='error';text='';confidence=0} | ConvertTo-Json -Compress }
  if ($SelfTest) { [Console]::Error.WriteLine($_.Exception.Message) }
} finally {
  if ($engine) { $engine.Dispose() }
  if ($speaker) { $speaker.Dispose() }
}
