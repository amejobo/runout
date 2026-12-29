set -e
pip install -q numpy onnxruntime; which ffmpeg >/dev/null || brew install -q ffmpeg
python lab/sep.py $1
