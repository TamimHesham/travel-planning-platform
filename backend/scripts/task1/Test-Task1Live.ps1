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

Write-Host 'This check creates one disposable traveler, one post and one itinerary.'
Write-Host 'It tests only that traveler, then soft-deactivates it and hides its content.'
Write-Host 'Enter your seeded admin credentials locally. Do not send credentials to chat.'
$credential = Get-Credential -Message 'Seeded administrator login'
$admin = New-Login $credential.UserName ($credential.GetNetworkCredential().Password)
$credential = $null
Assert-True ($admin.User.role -eq 'admin') 'The supplied account is not an administrator.'

$null = Invoke-Check GET '/admin/bookings?page=1' -Session $admin.Session
$null = Invoke-Check GET '/admin/bookings?type=flight&status=Confirmed&page=1' -Session $admin.Session
$null = Invoke-Check GET '/admin/bookings?type=hotel&status=Confirmed&page=1' -Session $admin.Session
$null = Invoke-Check GET '/admin/bookings?page=0' -Session $admin.Session -Expected @(400)
$null = Invoke-Check GET '/admin/accounts?page=1' -Session $admin.Session
$null = Invoke-Check GET '/admin/audit-logs/search?page=1' -Session $admin.Session

$tag = [guid]::NewGuid().ToString('N')
$email = "task1-$tag@example.test"
$password = "Start9!$tag"
$temp = "Reset9!$tag"
$replacement = "Changed9!$tag"
$registered = Invoke-Check POST '/auth/register' -Body @{ firstName = 'Task1'; lastName = 'Smoke'; email = $email; password = $password; acceptTerms = $true } -Expected @(201)
$id = $registered.user.id
Assert-True (-not [string]::IsNullOrWhiteSpace($id)) 'Registration returned no account ID.'
Write-Host "Disposable account ID: $id"
$traveler = New-Login $email $password
$null = Invoke-Check GET '/users/me' -Session $traveler.Session
$null = Invoke-Check GET '/admin/bookings' -Session $traveler.Session -Expected @(403)

$null = Invoke-Check POST "/admin/users/$id/reset-password" -Body @{ password = $temp } -Session $admin.Session -Expected @(201)
$null = Invoke-Check GET '/auth/me' -Session $traveler.Session -Expected @(401)
$traveler = New-Login $email $temp
Assert-True ([bool]$traveler.User.mustChangePassword) 'Reset did not require a password change.'
$null = Invoke-Check GET '/flight-bookings' -Session $traveler.Session -Expected @(403)
$null = Invoke-Check GET '/posts/mine' -Session $traveler.Session -Expected @(403)
$null = Invoke-Check PATCH '/users/change-password' -Body @{ currentPassword = $temp; newPassword = $replacement } -Session $traveler.Session
$traveler = New-Login $email $replacement

$post = Invoke-Check POST '/posts' -Body @{ title = "Task1 smoke $tag"; content = 'Disposable account-deactivation test content.'; status = 'published' } -Session $traveler.Session -Expected @(201)
$postId = $post._id
Assert-True (-not [string]::IsNullOrWhiteSpace($postId)) 'Post creation returned no ID.'
$null = Invoke-Check GET "/posts/$postId"
$itinerary = Invoke-Check POST '/itineraries' -Body @{ title = "Task1 smoke $tag"; country = 'Egypt'; startDate = (Get-Date).AddDays(30).ToString('yyyy-MM-dd') } -Session $traveler.Session -Expected @(201)
$itineraryId = $itinerary._id
Assert-True (-not [string]::IsNullOrWhiteSpace($itineraryId)) 'Itinerary creation returned no ID.'
$null = Invoke-Check GET "/itineraries/$itineraryId" -Session $admin.Session -Expected @(403,404)
$null = Invoke-Check PATCH "/itineraries/$itineraryId" -Body @{ isPublic = $true } -Session $traveler.Session

$null = Invoke-Check PATCH "/admin/accounts/$id/suspend" -Session $admin.Session
$null = Invoke-Check GET '/auth/me' -Session $traveler.Session -Expected @(401)
$null = Invoke-Check POST '/auth/login' -Body @{ email = $email; password = $replacement } -Expected @(401)
$null = Invoke-Check GET "/posts/$postId"
$null = Invoke-Check PATCH "/admin/accounts/$id/reactivate" -Session $admin.Session
$traveler = New-Login $email $replacement
$notifications = Invoke-Check GET '/notifications' -Session $traveler.Session
Assert-True ($notifications.total -ge 2) 'Suspension/reactivation notifications were not persisted.'
$null = Invoke-Check DELETE '/users/me' -Body @{ confirmed = $false } -Session $traveler.Session -Expected @(400)
$null = Invoke-Check DELETE '/users/me' -Body @{ confirmed = $true } -Session $traveler.Session
$null = Invoke-Check GET '/auth/me' -Session $traveler.Session -Expected @(401)
$null = Invoke-Check POST '/auth/login' -Body @{ email = $email; password = $replacement } -Expected @(401)
$null = Invoke-Check GET "/posts/$postId" -Expected @(404)
$logs = Invoke-Check GET "/admin/audit-logs/search?targetId=$id" -Session $admin.Session
Assert-True ($logs.total -ge 3) 'Reset/suspension/reactivation audit entries were not persisted.'
$null = Invoke-Check POST '/auth/logout' -Session $admin.Session
Write-Host 'ALL TASK 1 LIVE SMOKE CHECKS PASSED'
Write-Host 'Still verify an upcoming confirmed booking blocks deactivation and test provider/moderator flows against disposable provider records.'
