<#
.SYNOPSIS
    Finds Broadlink IR blasters on the local network and prints the value for BROADLINK_HOST.

.DESCRIPTION
    Sends the Broadlink discovery packet (UDP broadcast to port 80) and decodes the replies.
    A genuine reply carries command byte 0x07, the device type, its IP and its MAC.
    With no -LocalIP, every real IPv4 interface is tried in turn: a reply only comes back on
    the interface that actually shares a link with the device.

.EXAMPLE
    pwsh -File scripts/discover-broadlink.ps1
    pwsh -File scripts/discover-broadlink.ps1 -LocalIP 192.168.1.19 -Timeout 10
#>
param(
    # Local IPv4 address to send from. Defaults to trying every usable interface.
    [string]$LocalIP,
    # Seconds to listen for replies, per interface.
    [int]$Timeout = 5
)

$ErrorActionPreference = 'Stop'

# Broadlink device types we know how to name; anything else still gets reported.
$deviceNames = @{
    0x2712 = 'RM2'; 0x2737 = 'RM mini'; 0x273d = 'RM pro phicomm'; 0x2783 = 'RM2 home plus'
    0x277c = 'RM2 home plus GDT'; 0x278f = 'RM mini shate'; 0x27c2 = 'RM mini 3'
    0x27c7 = 'RM mini 3'; 0x27cc = 'RM mini 3'; 0x27de = 'RM mini 3'
    0x51da = 'RM4 mini'; 0x5f36 = 'RM mini 3'; 0x6026 = 'RM4 pro'; 0x6070 = 'RM4C mini'
    0x610e = 'RM4 mini'; 0x610f = 'RM4C mini'; 0x61a2 = 'RM4 pro'; 0x62bc = 'RM4 mini'
    0x648d = 'RM4 mini'; 0x649b = 'RM4 pro'; 0x653c = 'RM4 pro'
    0x520b = 'RM4 pro'; 0x520c = 'RM4 mini'; 0x520d = 'RM4C mini'
}

function Invoke-BroadlinkDiscovery {
    param([string]$From, [int]$Seconds, [hashtable]$Found)

    # Build the 0x30-byte discovery packet: local time, sender address/port, command 6, checksum.
    $pkt = New-Object byte[] 0x30
    $now = Get-Date
    $tz  = [int]([TimeZoneInfo]::Local.GetUtcOffset($now).TotalHours)
    if ($tz -lt 0) {
        $pkt[0x08] = [byte](256 + $tz); $pkt[0x09] = 0xff; $pkt[0x0a] = 0xff; $pkt[0x0b] = 0xff
    } else {
        $pkt[0x08] = [byte]$tz
    }
    $pkt[0x0c] = [byte]($now.Year -band 0xff)
    $pkt[0x0d] = [byte]($now.Year -shr 8)
    $pkt[0x0e] = [byte]$now.Minute
    $pkt[0x0f] = [byte]$now.Hour
    $pkt[0x10] = [byte]($now.Year % 100)
    $pkt[0x11] = [byte][int]$now.DayOfWeek
    $pkt[0x12] = [byte]$now.Day
    $pkt[0x13] = [byte]$now.Month

    $ipBytes = ([Net.IPAddress]::Parse($From)).GetAddressBytes()
    [Array]::Reverse($ipBytes)          # the packet carries the address little-endian
    [Array]::Copy($ipBytes, 0, $pkt, 0x18, 4)

    $sock = New-Object Net.Sockets.UdpClient
    try {
        $sock.EnableBroadcast = $true
        $sock.Client.Bind((New-Object Net.IPEndPoint([Net.IPAddress]::Parse($From), 0)))
        $port = $sock.Client.LocalEndPoint.Port
        $pkt[0x1c] = [byte]($port -band 0xff)
        $pkt[0x1d] = [byte]($port -shr 8)
        $pkt[0x26] = 6                   # 6 = discover, replies come back as 7

        $sum = 0xbeaf
        foreach ($b in $pkt) { $sum += $b }
        $sum = $sum -band 0xffff
        $pkt[0x20] = [byte]($sum -band 0xff)
        $pkt[0x21] = [byte]($sum -shr 8)

        Write-Host "Discovering from ${From}:${port} ..."

        # The global broadcast reaches devices on subnets we did not guess from the address.
        $subnet = ($From -replace '\.\d+$', '.255')
        foreach ($dest in @('255.255.255.255', $subnet) | Select-Object -Unique) {
            try {
                [void]$sock.Send($pkt, $pkt.Length, (New-Object Net.IPEndPoint([Net.IPAddress]::Parse($dest), 80)))
            } catch {
                Write-Warning "send to ${dest} failed: $_"
            }
        }

        $sock.Client.ReceiveTimeout = 1000
        $deadline = (Get-Date).AddSeconds($Seconds)
        while ((Get-Date) -lt $deadline) {
            $ep = New-Object Net.IPEndPoint([Net.IPAddress]::Any, 0)
            try { $data = $sock.Receive([ref]$ep) } catch { continue }   # receive timeout, keep waiting
            if ($data.Length -lt 0x40 -or $data[0x26] -ne 7) { continue }

            $ip = $ep.Address.ToString()
            if ($Found.ContainsKey($ip)) { continue }

            $mac = (($data[0x3f], $data[0x3e], $data[0x3d], $data[0x3c], $data[0x3b], $data[0x3a]) |
                ForEach-Object { '{0:x2}' -f $_ }) -join ':'
            $devtype = ([int]$data[0x35] -shl 8) -bor [int]$data[0x34]
            $model = if ($deviceNames.ContainsKey($devtype)) { $deviceNames[$devtype] } else { 'unknown model' }

            $Found[$ip] = $true
            Write-Host ("  {0}  mac={1}  type=0x{2:x4} ({3})" -f $ip, $mac, $devtype, $model)
        }
    } finally {
        $sock.Close()
    }
}

if ($LocalIP) {
    $candidates = @($LocalIP)
} else {
    # Skip loopback and link-local: those interfaces have no route to the device.
    $candidates = Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } |
        Select-Object -ExpandProperty IPAddress -Unique
}

$found = @{}
foreach ($ip in $candidates) { Invoke-BroadlinkDiscovery -From $ip -Seconds $Timeout -Found $found }

if ($found.Count -eq 0) {
    Write-Host ''
    Write-Host 'No Broadlink devices replied.'
    Write-Host 'Check the device is on this subnet (not a guest VLAN) and that Windows Firewall is not blocking the reply.'
    exit 1
}

Write-Host ''
Write-Host 'Add to .env:'
foreach ($ip in $found.Keys) { Write-Host "  BROADLINK_HOST=$ip" }
