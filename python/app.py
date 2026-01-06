from flask import Flask, request, jsonify
import whisper
import os

app = Flask(__name__)

print("--- INICIANDO CARGAMENTO DA IA (BASE) ---")
model = whisper.load_model("base") 
print("--- IA CARREGADA COM SUCESSO ---")

@app.route('/transcrever', methods=['POST'])
def transcrever():
    if 'audio' not in request.files:
        return jsonify({"erro": "Nenhum arquivo enviado"}), 400

    audio_file = request.files['audio']
    caminho_temp = "temp_audio.wav"
    audio_file.save(caminho_temp)

    try:
        result = model.transcribe(caminho_temp, language='pt', fp16=False)
        
        texto = result['text']
        print(f"✅ Texto detectado: {texto}")
        
        return jsonify({"texto": texto})
    
    except Exception as e:
        print(f"❌ ERRO NO PYTHON: {str(e)}")
        return jsonify({"erro": str(e)}), 500
        
    finally:
        if os.path.exists(caminho_temp):
            os.remove(caminho_temp)

if __name__ == '__main__':
    # Roda na porta 5000
    app.run(host='0.0.0.0', port=5000)