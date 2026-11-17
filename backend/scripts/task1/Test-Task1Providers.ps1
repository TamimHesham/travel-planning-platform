param([string]$BaseUrl = 'http://localhost:3000/api')
$ErrorActionPreference = 'Stop'

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Invoke-Check {
    param([string]$Method, [string]$Path, $Body, $Session, [int[]]$Expected = @(200))
    $options = @{ Uri = "$BaseUrl$Path"; Method = $Method; UseBasicParsing = $true }
    if ($null -ne $Session) { $options.WebSession = $Session }
    if ($null -ne $Body) { $options.Body = ($Body | ConvertTo-Json -Depth 20); $options.ContentType = 'application/json' }
    try {
        $response = Invoke-WebRequest @options
        $status = [int]$response.StatusCode
        $content = $response.Content
    } catch {
        if ($null -eq $_.Exception.Response) { throw }
        $status = [int]$_.Exception.Response.StatusCode
        $content = $null
    }
    if ($Expected -notcontains $status) { throw "$Method $Path returned HTTP $status; expected $($Expected -join ', ')." }
    Write-Host "PASS $Method $Path (HTTP $status)"
    if ($content) { return ($content | ConvertFrom-Json) }
}
function New-Login([string]$Email, [string]$Password) {
    $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $result = Invoke-Check -Method POST -Path '/auth/login' -Body @{ email = $Email; password = $Password } -Session $session
    return @{ Session = $session; User = $result.user }
}

Write-Host 'This check creates disposable hotel/airline providers and moderators.'
Write-Host 'On success it suspends its test moderators and deactivates its test providers.'
$credential = Get-Credential -Message 'Seeded administrator login'
$admin = New-Login $credential.UserName ($credential.GetNetworkCredential().Password)
$credential = $null
Assert-True ($admin.User.role -eq 'admin') 'Administrator required.'
$tag = [guid]::NewGuid().ToString('N')

foreach ($type in @('airline', 'hotel')) {
    $providers = @()
    foreach ($index in @(1, 2)) {
        if ($type -eq 'airline') {
            $payload = @{ name = "Task1 test $tag $index"; code = ('T' + [guid]::NewGuid().ToString('N').Substring(0, 8)).ToUpper() }
            $created = Invoke-Check POST '/airlines' -Body $payload -Session $admin.Session -Expected @(201)
        } else {
            $payload = @{
                name = "Task1 test $tag $index"; description = 'Disposable Task 1 test hotel'
                address = 'Test address'; city = 'Cairo'; country = 'Egypt'; starRating = 3
                policy = @{ checkInTime = '15:00'; checkOutTime = '11:00'; cancellationTiers = @(); houseRules = @() }
            }
            $created = Invoke-Check POST '/hotels' -Body $payload -Session $admin.Session -Expected @(201)
        }
        Assert-True (-not [string]::IsNullOrWhiteSpace($created._id)) 'Provider ID missing.'
        $providers += $created._id
        Write-Host "Disposable $type provider: $($created._id)"
    }
    $providerId = $providers[0]
    $otherId = $providers[1]
    $email = "task1-$type-$tag@example.test"
    $password = "Temp9!$tag"
    $newPassword = "New9!$tag"
    $moderatorBody = @{
        firstName = 'Task1'; lastName = 'Moderator'; email = $email
        role = "${type}_moderator"; assignedProviderId = ([guid]::NewGuid().ToString('N').Substring(0, 24))
        temporaryPassword = $password
    }
    $null = Invoke-Check POST '/admin/moderators' -Body $moderatorBody -Session $admin.Session -Expected @(404)
    $moderatorBody.assignedProviderId = $providerId
    $createdModerator = Invoke-Check POST '/admin/moderators' -Body $moderatorBody -Session $admin.Session -Expected @(201)
    $moderatorId = $createdModerator.moderator.id
    Assert-True (-not [string]::IsNullOrWhiteSpace($moderatorId)) 'Moderator ID missing.'
    Write-Host "Disposable moderator: $moderatorId"
    $moderator = New-Login $email $password
    Assert-True ([bool]$moderator.User.mustChangePassword) 'First-login password change not required.'
    $null = Invoke-Check GET '/notifications' -Session $moderator.Session -Expected @(403)
    $null = Invoke-Check PATCH '/users/change-password' -Body @{ currentPassword = $password; newPassword = $newPassword } -Session $moderator.Session
    $moderator = New-Login $email $newPassword
    $path = if ($type -eq 'hotel') { '/hotels/' } else { '/airlines/' }
    $null = Invoke-Check PATCH "$path$providerId" -Body @{ name = "Task1 verified $tag" } -Session $moderator.Session
    $null = Invoke-Check PATCH "$path$otherId" -Body @{ name = 'Must not be accepted' } -Session $moderator.Session -Expected @(403)
    if ($type -eq 'hotel') {
        $null = Invoke-Check GET "/hotels/$providerId/reservations" -Session $moderator.Session
        $null = Invoke-Check GET "/hotels/$otherId/reservations" -Session $moderator.Session -Expected @(403)
    }
    $null = Invoke-Check PATCH "/admin/accounts/$moderatorId/suspend" -Session $admin.Session
    $null = Invoke-Check POST '/auth/login' -Body @{ email = $email; password = $newPassword } -Expected @(401)
    $provider = Invoke-Check GET "$path$providerId"
    if ($type -eq 'airline') { Assert-True ($provider.isActive -ne $false) 'Moderator suspension deactivated the airline.' }
    $null = Invoke-Check PATCH "/admin/accounts/$moderatorId/reactivate" -Session $admin.Session
    $moderator = New-Login $email $newPassword
    $null = Invoke-Check PATCH "/admin/providers/$type/$providerId/deactivate" -Session $admin.Session
    if ($type -eq 'hotel') {
        $null = Invoke-Check GET "/hotels/$providerId" -Expected @(404)
        $null = Invoke-Check GET "/hotels/$providerId/reservations" -Session $moderator.Session
    } else {
        $provider = Invoke-Check GET "/airlines/$providerId"
        Assert-True ($provider.isActive -eq $false) 'Airline remained active.'
    }
    $null = Invoke-Check PATCH "/admin/providers/$type/$providerId/reactivate" -Session $admin.Session
    $null = Invoke-Check GET "$path$providerId"
    $notifications = Invoke-Check GET '/notifications' -Session $moderator.Session
    Assert-True ($notifications.total -ge 4) 'Status notifications were not all persisted.'
    $logs = Invoke-Check GET "/admin/audit-logs/search?targetId=$providerId" -Session $admin.Session
    Assert-True ($logs.total -ge 2) 'Provider audit records were not persisted.'
    $null = Invoke-Check PATCH "/admin/accounts/$moderatorId/suspend" -Session $admin.Session
    foreach ($id in $providers) {
        $null = Invoke-Check PATCH "/admin/providers/$type/$id/deactivate" -Session $admin.Session
    }
    Write-Host "PASS $type moderator/provider checks. Test records left disabled."
}
$null = Invoke-Check POST '/auth/logout' -Session $admin.Session
Write-Host 'ALL TASK 1 PROVIDER/MODERATOR CHECKS PASSED'
Write-Host 'This test does not yet check real flight search/holds or confirmed-booking preservation. The upcoming-booking deactivation blocker also still needs live verification.'
