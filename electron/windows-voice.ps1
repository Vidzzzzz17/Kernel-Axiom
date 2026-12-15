param([ValidateSet("listen","speak","skip")][string]$Mode)
$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
if ($Mode -ne "speak") {
  $recognizers = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  if ($recognizers.Count -eq 0) { throw "No desktop speech recognition pack installed." }
  $wanted = [System.Globalization.CultureInfo]::CurrentUICulture.Name
  $recognizer = $recognizers | Where-Object { $_.Culture.Name -eq $wanted } | Select-Object -First 1
  if (!$recognizer) { $recognizer = $recognizers[0] }
  $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($recognizer)
  try {
    $engine.SetInputToDefaultAudioDevice()
    $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(700)
    if ($Mode -eq "skip") {
      # One literal command, not background dictation.
      $grammar = [System.Speech.Recognition.GrammarBuilder]::new()
      $grammar.Culture = $recognizer.Culture
      $grammar.Append("Axiom skip this reply")
      $engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($grammar))
      $result = $engine.Recognize([TimeSpan]::FromSeconds(25))
      if ($result -and $result.Confidence -ge 0.82 -and $result.Text -ieq "Axiom skip this reply") {
        [Console]::Write("skip")
      }
    } else {
      $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
      $result = $engine.Recognize([TimeSpan]::FromSeconds(5))
      if ($result) { [Console]::Write($result.Text) }
    }
  } finally { $engine.Dispose() }
} else {
  $message = [Console]::In.ReadToEnd()
  if ($message.Length -gt 700) { throw "Spoken text exceeds limit." }
  $voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()
  try { $voice.Speak($message) } finally { $voice.Dispose() }
}
