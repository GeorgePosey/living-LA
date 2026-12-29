#!/bin/sh
# Run a heavy job on a Mac and stop it before the machine runs out of memory:
#   tools/dev/guard.sh <log> <command...>
# Every 3 s it reads the free-memory percentage and the swap in use, and logs them with the job's own memory. The job and
# everything it started are stopped when free memory stays under FREE_MIN (10 %) for three readings, or when swap has grown
# by more than SWAP_MAX (6000 MB) since the start.
LOG=$1; shift; FREE_MIN=${FREE_MIN:-10}; SWAP_MAX=${SWAP_MAX:-6000}
free() { memory_pressure -Q 2>/dev/null | sed -n 's/.*percentage: \([0-9]*\)%.*/\1/p'; }
swap() { sysctl -n vm.swapusage | sed 's/.*used = \([0-9]*\).*/\1/'; }
set -m; "$@" & JOB=$!; S0=$(swap); LOW=0; echo "$(date +%T) start pid $JOB swap $S0 MB" > "$LOG"
trap 'kill -TERM -$JOB 2>/dev/null; exit 130' INT TERM
while kill -0 $JOB 2>/dev/null; do
  F=$(free); W=$(swap); R=$(ps -axo pgid,rss | awk -v g=$JOB '$1==g{s+=$2} END{printf "%d", s/1024}'); echo "$(date +%T) free $F% swap $W MB job $R MB" >> "$LOG"
  if [ "${F:-100}" -lt "$FREE_MIN" ]; then LOW=$((LOW + 1)); else LOW=0; fi
  if [ $LOW -ge 3 ] || [ $((W - S0)) -gt "$SWAP_MAX" ]; then echo "$(date +%T) STOPPED: free $F%, swap grew $((W - S0)) MB" | tee -a "$LOG"; kill -TERM -$JOB 2>/dev/null; sleep 3; kill -KILL -$JOB 2>/dev/null; exit 99; fi
  sleep 3
done
wait $JOB; C=$?; echo "$(date +%T) finished with $C" >> "$LOG"; exit $C
