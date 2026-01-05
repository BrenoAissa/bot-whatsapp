from flask import Flask, request, jsonify
import subprocess
import os
import uuid

app = Flask(__name__)

AUDIO_DIR = "audios"
os.makedirs(AUDIO_DIR, exist_ok=True)

@app.route("/transcrever", methods=["POST"])
def transcrever():
    if "audio" not in request.files:
        return jsonify({"erro": "Nenhum áudio enviado"}), 400

    audio = request.files["audio"]
    file_id = str(uuid.uuid4())
    wav_path = os.path.join(AUDIO_DIR, f"{file_id}.wav")

    audio.save(wav_path)

    try:
        result = subprocess.run(
            ["whipper", wav_path],
            capture_output=True,
            text=True
        )

        texto = result.stdout.strip()

        return jsonify({
            "texto": texto
        })

    except Exception as e:
        return jsonify({"erro": str(e)}), 500


if __name__ == "__main__":
    app.run(port=5000, debug=True)
