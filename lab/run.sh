set -e
pip install -q numpy onnxruntime; which ffmpeg >/dev/null || { if which brew >/dev/null; then brew install -q ffmpeg; else sudo apt-get update -qq; sudo apt-get install -y -qq ffmpeg >/dev/null; fi; }; sysctl -n machdep.cpu.brand_string hw.ncpu 2>/dev/null || true
python lab/sep.py $1
