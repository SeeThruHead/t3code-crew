#!/bin/zsh
set -eu
export PATH=/Users/shanekeulen/.local/share/vite-plus/bin:$PATH
fixture=/Users/shanekeulen/code/t3code/apps/web/plugins/crew/fuzz/fixture
home=${T3_FUZZ_HOME:-/Users/shanekeulen/code/t3code/.t3/fuzz}
cd /Users/shanekeulen/code/t3code/apps/server

t3() { node src/bin.ts "$@" --base-dir "$home" 2>&1 | grep -v -e ExperimentalWarning -e trace-warnings; }

for project in chief alpha beta gamma loose delta ops; do
  t3 project add "$fixture/$project" --title "$project"
done

start() {
  t3 thread start "$fixture/$1" "say hi" --title "$2" --provider devReplay --model showcase
}

start chief chief
start alpha alpha
start alpha "alpha task one"
start alpha "alpha task two"
start beta beta-lead
start beta "beta job"
start gamma gamma
start loose "random chat"
start loose "another loose thread"
start ops ops
start ops "ops worker"
