$j = 'C:\vCode\tools\jdk-17.0.21+9\bin\java.exe'
$o = 'C:\vCode\egovvibe-output'
$r = "$o\run"
New-Item -ItemType Directory -Force "$o\logs" | Out-Null

function Start-Svc($name, $extra) {
    $jargs = @(("-Dloader.path=$r\lib"), '-cp', "$o\$name\target\$name-1.0.0.jar", 'org.springframework.boot.loader.launch.PropertiesLauncher') + $extra | % { if ($_ -match '[; ]') { '"' + $_ + '"' } else { $_ } }
    Start-Process $j -ArgumentList $jargs -RedirectStandardOutput "$o\logs\$name.out.log" -RedirectStandardError "$o\logs\$name.err.log" -WindowStyle Hidden
}

$h2 = '--spring.datasource.driver-class-name=org.h2.Driver', '--spring.datasource.username=sa', '--spring.datasource.password=', '--spring.sql.init.mode=always'
Start-Svc 'EurekaServer' @()
Start-Sleep 15
Start-Svc 'ConfigServer' @()
Start-Svc 'EgovNotice' ($h2 + '--spring.datasource.url=jdbc:h2:file:C:/vCode/egovvibe-output/run/notice;MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE', "--spring.sql.init.schema-locations=file:$r/notice-schema.sql")
Start-Svc 'EgovComplaint' ($h2 + '--spring.datasource.url=jdbc:h2:file:C:/vCode/egovvibe-output/run/complaint;MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE', "--spring.sql.init.schema-locations=file:$r/complaint-schema.sql")
Start-Sleep 30
Start-Svc 'GatewayServer' @()
Start-Process python -ArgumentList "$r\ui\server.py" -RedirectStandardOutput "$o\logs\ui.out.log" -RedirectStandardError "$o\logs\ui.err.log" -WindowStyle Hidden


