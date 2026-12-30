# Local Windows speech, one bounded utterance. No network service or recording file.
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$engine = $null
$stream = $null
$speaker = $null
$result = @{ status = 'unavailable'; text = ''; confidence = 0 }
try {
  Add-Type -AssemblyName System.Speech
  $recognizers = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.Name -like 'en-*' })
  if ($recognizers.Count -gt 0) {
    $preferred = @($recognizers | Where-Object {$_.Culture.Name -eq [System.Globalization.CultureInfo]::CurrentUICulture.Name})
    $info = if ($preferred.Count -gt 0) { $preferred[0] } else { $recognizers[0] }
    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($info)
    $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(5)
    $engine.BabbleTimeout = [TimeSpan]::FromSeconds(3)
    $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(450)
    $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(700)
    $builder = New-Object System.Speech.Recognition.GrammarBuilder
    $builder.Culture = $info.Culture
    $choices = New-Object System.Speech.Recognition.Choices
    $choices.Add([string[]]@('stop axiom','stop task','cancel task','stop listening'))
    $builder.Append($choices)
    $commandGrammar = [System.Speech.Recognition.Grammar]::new($builder)
    $engine.LoadGrammar($commandGrammar)
    if ($SelfTest) {
      # CI-only synthetic speech sample; not exposed through the renderer bridge.
      $speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
      $voice = @($speaker.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1)
      if ($voice.Count -eq 0) { $result = @{ status = 'unavailable'; text = ''; confidence = 0 }; $result | ConvertTo-Json -Compress; return }
      $speaker.SelectVoice($voice[0].VoiceInfo.Name)
      $stream = New-Object System.IO.MemoryStream
      $speaker.SetOutputToWaveStream($stream)
      $speaker.Speak('stop task')
      $speaker.SetOutputToNull()
      $stream.Position = 0
      $engine.SetInputToWaveStream($stream)
    } else {
      $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
      $engine.SetInputToDefaultAudioDevice()
    }
    $result = @{ status = 'empty'; text = ''; confidence = 0 }
    $recognized = $engine.Recognize([TimeSpan]::FromSeconds(5))
    if ($null -ne $recognized -and $recognized.Text) {
      $result = @{ status = 'recognized'; text = $recognized.Text; confidence = [double]$recognized.Confidence }
    }
  }
} catch {
  $result = @{ status = 'error'; text = ''; confidence = 0 }
  if ($SelfTest) { [Console]::Error.WriteLine($_.Exception.Message) }
} finally {
  if ($engine) { $engine.Dispose() }
  if ($speaker) { $speaker.Dispose() }
  if ($stream) { $stream.Dispose() }
}
$result | ConvertTo-Json -Compress
