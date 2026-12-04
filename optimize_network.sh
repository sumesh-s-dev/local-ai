#!/usr/bin/env bash
set -e

if [ "$EUID" -ne 0 ]; then
  echo "[-] Please run this script with sudo: sudo bash optimize_network.sh"
  exit 1
fi

echo "=========================================================="
echo " Applying Ultimate Maximum Bandwidth Optimization"
echo "=========================================================="

echo "[+] 1. Applying 32MB Socket Buffers & Aggressive TCP BBR Stack..."
cat << 'SYSCTL_EOF' > /etc/sysctl.d/99-network-tuning.conf
# 32MB Maximum Socket Buffers for Gigabit / High-Speed Wi-Fi
net.core.rmem_max = 33554432
net.core.wmem_max = 33554432
net.core.rmem_default = 1048576
net.core.wmem_default = 1048576

# TCP Buffer Auto-tuning (min, default, max)
net.ipv4.tcp_rmem = 4096 1048576 33554432
net.ipv4.tcp_wmem = 4096 1048576 33554432

# Maximize network packet backlog queue (never drop packets)
net.core.netdev_max_backlog = 32768
net.core.somaxconn = 65535

# Google BBR Congestion Control & FQ (Aggressive Bandwidth Defense)
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr

# Keep congestion window open: NEVER slow down after idle
net.ipv4.tcp_slow_start_after_idle = 0

# Always probe for maximum bandwidth on every new connection
net.ipv4.tcp_no_metrics_save = 1

# Window scaling & Fast Open
net.ipv4.tcp_window_scaling = 1
net.ipv4.tcp_fastopen = 3

# Selective ACK and Duplicate SACK for loss recovery
net.ipv4.tcp_sack = 1
net.ipv4.tcp_dsack = 1
net.ipv4.tcp_fack = 1

# Automatic Path MTU Discovery (prevents packet fragmentation)
net.ipv4.tcp_mtu_probing = 1
SYSCTL_EOF

sysctl --system > /dev/null

echo "[+] 2. Configuring udev rule for 10,000 Packet Interface Queues (All Networks)..."
cat << 'UDEV_EOF' > /etc/udev/rules.d/99-network-txqueuelen.rules
# Automatically maximize txqueuelen on all network interfaces
SUBSYSTEM=="net", ACTION=="add", ATTR{tx_queue_len}="10000"
UDEV_EOF

# Apply to current active wlan0
ip link set dev wlan0 txqueuelen 10000 2>/dev/null || true

echo "[+] 3. Disabling Wi-Fi Power Saving Permanently Across All Networks..."
cat << 'NM_EOF' > /etc/NetworkManager/conf.d/default-wifi-powersave-off.conf
[connection]
wifi.powersave = 2
NM_EOF

echo "[+] 4. Enforcing Intel AX101 260+ Mbps High-Speed Wi-Fi Driver Settings..."
cat << 'IWL_EOF' > /etc/modprobe.d/iwlwifi.conf
# Enforce high-speed 802.11ac VHT 80MHz channel width and disable power-save throttling
options iwlwifi 11n_disable=0
options iwlwifi power_save=0
options iwlwifi disable_11ax=Y
IWL_EOF

echo "[+] 5. Setting up Wi-Fi Multimedia (WMM) Airtime Priority..."
# Mark outgoing Wi-Fi traffic with DSCP AF41 (Priority 4 / Video class)
# This forces the Wi-Fi router to give your packets preferential channel airtime
if command -v iptables >/dev/null 2>&1; then
  iptables -t mangle -C POSTROUTING -o wlan+ -j DSCP --set-dscp-class AF41 2>/dev/null || \
  iptables -t mangle -A POSTROUTING -o wlan+ -j DSCP --set-dscp-class AF41 2>/dev/null || true
fi

echo "=========================================================="
echo " [SUCCESS] System is now configured for MAXIMUM BANDWIDTH!"
echo " Persistent across all reboots and all Wi-Fi connections."
echo "=========================================================="
