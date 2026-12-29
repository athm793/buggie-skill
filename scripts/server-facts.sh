#!/bin/sh
# buggie — server-facts: what server-check.mjs needs to know about a Linux server. It only reads: nothing is installed,
# changed or sent anywhere, and no secret value, key or file content is printed. Run by the owner of the server:
#   ssh my-server 'sh -s' < server-facts.sh > server.txt
have() { command -v "$1" >/dev/null 2>&1; }
s() { printf '## %s\n' "$1"; }
s who; id -u
s os; [ -r /etc/os-release ] && grep -E '^(ID|VERSION_ID|PRETTY_NAME)=' /etc/os-release
s listen; if have ss; then ss -tlnpH 2>/dev/null || ss -tlnH; else echo unknown; fi
s sshd; if have sshd; then sshd -T 2>/dev/null | grep -iE '^(port|permitrootlogin|passwordauthentication|kbdinteractiveauthentication|permitemptypasswords) ' || echo unknown; else echo unknown; fi
s keys; for f in /root/.ssh/authorized_keys /home/*/.ssh/authorized_keys; do [ -r "$f" ] && printf '%s %s\n' "$(grep -cvE '^[[:space:]]*(#|$)' "$f")" "$f"; done
s rootusers; awk -F: '$3==0{print $1}' /etc/passwd 2>/dev/null
s firewall; if have ufw; then ufw status 2>/dev/null | head -1; fi; if have firewall-cmd; then echo "firewalld $(firewall-cmd --state 2>/dev/null)"; fi; if have nft; then echo "nft-rules $(nft list ruleset 2>/dev/null | grep -c 'drop\|reject')"; fi
s updates; if [ -r /etc/apt/apt.conf.d/20auto-upgrades ]; then grep -c 'Unattended-Upgrade "1"' /etc/apt/apt.conf.d/20auto-upgrades | sed 's/^/auto /'; elif have dnf; then echo "auto $(systemctl is-enabled dnf-automatic.timer 2>/dev/null | grep -c '^enabled')"; else echo unknown; fi
[ -f /var/run/reboot-required ] && echo reboot-needed
s docker; if have docker; then docker ps --format '{{.Names}}|{{.Ports}}' 2>/dev/null; else echo none; fi
s containers; if have docker; then for c in $(docker ps -q 2>/dev/null); do docker inspect --format '{{.Name}}|privileged={{.HostConfig.Privileged}}|net={{.HostConfig.NetworkMode}}|user={{.Config.User}}|{{range .Mounts}}{{.Source}},{{end}}' "$c" 2>/dev/null; done; fi
s rootapps; ps -eo user=,comm= 2>/dev/null | awk '$1=="root" && $2 ~ /^(node|python|python3|php|php-fpm|ruby|java|bun|deno|gunicorn|uvicorn)/{print $2}' | sort | uniq -c
s openenv; for d in /srv /var/www /opt /home /root; do [ -d "$d" ] && find "$d" -maxdepth 5 -name node_modules -prune -o -type f -name '.env*' ! -name '*.example' ! -name '*.sample' -perm -004 -print 2>/dev/null; done | head -50
s end
