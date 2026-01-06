const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const axios = require("axios");
const fs = require("fs");
const { exec } = require("child_process");
const FormData = require("form-data");
const path = require("path");

// Cria pasta de áudios se não existir
const AUDIO_DIR = path.join(__dirname, "audios");
if (!fs.existsSync(AUDIO_DIR)) {
  fs.mkdirSync(AUDIO_DIR);
}

// CONFIGURAÇÃO DO PUPPETEER PARA ORACLE CLOUD (LINUX)
const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    executablePath: '/snap/bin/chromium', // <--- O SEGREDO ESTÁ AQUI
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu'
    ]
  }
});

client.on("qr", qr => {
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  console.log("🤖 Bot conectado ao WhatsApp!");
});

client.on("message", async msg => {
  // --- LÓGICA DE TRANSCRIÇÃO ---
  if (msg.hasMedia && msg.type === "ptt") {
    try {
      const media = await msg.downloadMedia();
      const timestamp = Date.now();
      const oggPath = path.join(AUDIO_DIR, `${timestamp}.ogg`);
      const wavPath = path.join(AUDIO_DIR, `${timestamp}.wav`);

      fs.writeFileSync(oggPath, media.data, { encoding: "base64" });

      exec(`ffmpeg -y -i "${oggPath}" "${wavPath}"`, async (error) => {
        if (error) {
          console.error("Erro FFmpeg:", error);
          return; // Falha silenciosa para não travar
        }

        try {
            const formData = new FormData();
            formData.append("audio", fs.createReadStream(wavPath));

            // Envia para o Python local
            const response = await axios.post(
              "http://127.0.0.1:5000/transcrever",
              formData,
              { headers: formData.getHeaders() }
            );

            const texto = response.data.texto;
            if (texto) msg.reply(`📝 *Transcrição:*\n${texto}`);

            // Limpa arquivos
            fs.unlinkSync(oggPath);
            fs.unlinkSync(wavPath);

        } catch (apiError) {
            console.error("Erro API Python:", apiError.message);
        }
      });
    } catch (err) { console.error(err); }
  }

  // --- LÓGICA DE GASTOS ---
  if (msg.body.toLowerCase().startsWith("gastei")) {
    const partes = msg.body.split(" ");
    if(partes.length >= 3) {
        msg.reply(`💸 *Gasto Anotado!*\nValor: R$ ${partes[1]}\nItem: ${partes.slice(2).join(" ")}`);
    }
  }
});

client.initialize();