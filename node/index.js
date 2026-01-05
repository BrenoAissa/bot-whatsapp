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

const client = new Client({
  authStrategy: new LocalAuth()
});

client.on("qr", qr => {
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  console.log("🤖 Bot conectado ao WhatsApp!");
});

client.on("message", async msg => {

  // =========================
  // 🎙️ TRANSCRIÇÃO DE ÁUDIO
  // =========================
  if (msg.hasMedia && msg.type === "ptt") {
    try {
      await msg.reply("🎧 Recebi o áudio, transcrevendo...");

      const media = await msg.downloadMedia();

      const timestamp = Date.now();
      const oggPath = path.join(AUDIO_DIR, `${timestamp}.ogg`);
      const wavPath = path.join(AUDIO_DIR, `${timestamp}.wav`);

      fs.writeFileSync(oggPath, media.data, { encoding: "base64" });

      exec(`ffmpeg -y -i "${oggPath}" "${wavPath}"`, async (error) => {
        if (error) {
          await msg.reply("❌ Erro ao converter o áudio.");
          return;
        }

        const formData = new FormData();
        formData.append("audio", fs.createReadStream(wavPath));

        const response = await axios.post(
          "http://localhost:5000/transcrever",
          formData,
          { headers: formData.getHeaders() }
        );

        const texto = response.data.texto || "Não consegui transcrever 😕";

        await msg.reply(`📝 *Transcrição:*\n${texto}`);
      });

    } catch (err) {
      console.error(err);
      await msg.reply("❌ Erro ao processar o áudio.");
    }
  }

  // =========================
  // 💰 CONTROLE DE GASTOS
  // =========================
  if (msg.body.toLowerCase().startsWith("gastei")) {
    // Exemplo: "gastei 50 mercado"
    const partes = msg.body.split(" ");
    const valor = partes[1];
    const descricao = partes.slice(2).join(" ");

    await msg.reply(
      `💸 *Gasto registrado!*\n\n💰 Valor: R$ ${valor}\n📌 Descrição: ${descricao}`
    );
  }

});

client.initialize();
