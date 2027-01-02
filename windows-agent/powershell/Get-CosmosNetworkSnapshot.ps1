# Read-only Windows network snapshot for COSMOS Advanced Net Tool AI.
# Requires Windows PowerShell 5.1+ with NetTCPIP/NetAdapter modules.
# This script does not modify network configuration or transmit data.

[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Get-CosmosSection {
    param(
        [Parameter(Mandatory = $true)]
        [string] $Name,

        [Parameter(Mandatory = $true)]
        [scriptblock] $Collector
    )

    try {
        $items = @(& $Collector)
        [pscustomobject]@{
            name        = $Name
            status      = "OK"
            collectedAt = (Get-Date).ToUniversalTime().ToString("o")
            count       = $items.Count
            items       = $items
            error       = $null
        }
    }
    catch {
        [pscustomobject]@{
            name        = $Name
            status      = "ERROR"
            collectedAt = (Get-Date).ToUniversalTime().ToString("o")
            count       = 0
            items       = @()
            error       = $_.Exception.Message
        }
    }
}

$sections = @(
    Get-CosmosSection -Name "adapters" -Collector {
        Get-NetAdapter | Select-Object Name, InterfaceDescription, ifIndex, Status, LinkSpeed, MacAddress
    }

    Get-CosmosSection -Name "ipConfiguration" -Collector {
        Get-NetIPConfiguration | ForEach-Object {
            [pscustomobject]@{
                interfaceAlias = $_.InterfaceAlias
                interfaceIndex = $_.InterfaceIndex
                ipv4Address    = @($_.IPv4Address | ForEach-Object { $_.IPAddress })
                ipv6Address    = @($_.IPv6Address | ForEach-Object { $_.IPAddress })
                ipv4Gateway    = @($_.IPv4DefaultGateway | ForEach-Object { $_.NextHop })
                ipv6Gateway    = @($_.IPv6DefaultGateway | ForEach-Object { $_.NextHop })
                dnsServers     = @($_.DNSServer.ServerAddresses)
            }
        }
    }

    Get-CosmosSection -Name "routes" -Collector {
        Get-NetRoute | Select-Object InterfaceIndex, DestinationPrefix, NextHop, RouteMetric, State, AddressFamily
    }

    Get-CosmosSection -Name "dnsServers" -Collector {
        Get-DnsClientServerAddress | Select-Object InterfaceAlias, InterfaceIndex, AddressFamily, ServerAddresses
    }

    Get-CosmosSection -Name "connectionProfiles" -Collector {
        Get-NetConnectionProfile | Select-Object InterfaceAlias, InterfaceIndex, NetworkCategory, IPv4Connectivity, IPv6Connectivity
    }

    Get-CosmosSection -Name "adapterStatistics" -Collector {
        Get-NetAdapterStatistics | Select-Object Name, ReceivedBytes, SentBytes, ReceivedUnicastPackets, SentUnicastPackets, ReceivedPacketErrors, OutboundPacketErrors
    }
)

$failedSections = @($sections | Where-Object { $_.status -ne "OK" }).Count

[pscustomobject]@{
    schemaVersion = "1.0"
    source        = "windows-read-only-agent"
    collectedAt   = (Get-Date).ToUniversalTime().ToString("o")
    computerName  = $env:COMPUTERNAME
    platform      = [System.Environment]::OSVersion.VersionString
    status        = if ($failedSections -eq 0) { "COMPLETE" } else { "PARTIAL" }
    sectionCount  = $sections.Count
    failedSections = $failedSections
    sections      = $sections
} | ConvertTo-Json -Depth 8
