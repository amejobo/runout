#!/bin/sh
# Runs the real Player.java on a make-believe phone. Needs a JDK and: apt install libandroid-json-java
set -e; cd "$(dirname "$0")/../.."; T=$(mktemp -d); python3 test/phone/fakes.py $T/src; mkdir $T/out
J=$(ls /usr/share/java/com.android.json.jar)
javac -nowarn -d $T/out -cp $J $(find $T/src -name '*.java') src/app/crate/Player.java test/phone/PlayerTest.java 2>&1 | grep -v JAVA || true
java -cp $T/out:$J app.crate.PlayerTest 2>&1 | grep -v JAVA
