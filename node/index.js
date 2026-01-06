const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const axios = require("axios");
const fs = require("fs");
const { exec } = require("child_process");
const FormData = require("form-data");
const path = require("path");

// --- CONFIGURAÇÕES ---
const AUDIO_DIR = path.join(__dirname, "audios");
const DADOS_DIR = path.join(__dirname, "dados_usuarios");

const PALAVRAS_IGNORADAS = ["com", "de", "da", "do", "em", "na", "no", "in", "reais", "r$", "para", "por"];

if (!fs.existsSync(AUDIO_DIR)) fs.mkdirSync(AUDIO_DIR);
if (!fs.existsSync(DADOS_DIR)) fs.mkdirSync(DADOS_DIR);

function getArquivoUsuario(userId) {
    const numero = userId.replace(/\D/g, ''); 
    return path.join(DADOS_DIR, `gastos_${numero}.json`);
}

function salvarGasto(userId, valor, descricao) {
    const arquivo = getArquivoUsuario(userId);
    let dados = [];
    if (fs.existsSync(arquivo)) dados = JSON.parse(fs.readFileSync(arquivo));

    dados.push({
        data: new Date().toISOString(),
        valor: parseFloat(valor.replace(',', '.')),
        descricao: descricao
    });

    fs.writeFileSync(arquivo, JSON.stringify(dados, null, 2));
}

function gerarRelatorio(userId, dias) {
    const arquivo = getArquivoUsuario(userId);
    if (!fs.existsSync(arquivo)) return { total: "0.00", lista: "", vazia: true };

    const dados = JSON.parse(fs.readFileSync(arquivo));
    const hoje = new Date();
    const dataLimite = new Date();
    dataLimite.setDate(hoje.getDate() - dias);

    let total = 0;
    let lista = "";
    const filtrados = dados.filter(item => new Date(item.data) >= dataLimite).reverse();

    filtrados.forEach(item => {
        const dataFormatada = new Date(item.data).toLocaleDateString('pt-BR');
        total += item.valor;
        lista += `\n▪️ ${dataFormatada}: R$${item.valor.toFixed(2)} (${item.descricao})`;
    });

    return { total: total.toFixed(2), lista, vazia: filtrados.length === 0 };
}

async function processarComando(texto, msg) {
    // Limpa pontuação final e deixa minúsculo
    let comando = texto.toLowerCase().trim().replace(/[.,!?;:]$/, "");
    const userId = msg.from;

    // --- 1. RELATÓRIOS (COM CORREÇÃO FONÉTICA) ---
    
    // Semanal: aceita semana, semanal, semano, semanão...
    if (/sem([au]n[ao]l?|an[ãa]o)/.test(comando) || comando === "!semanal") {
        const rel = gerarRelatorio(userId, 7);
        return msg.reply(rel.vazia ? "📅 Nada gasto nos últimos 7 dias." : `📅 *Relatório Semanal*\n${rel.lista}\n\n💰 *TOTAL: R$ ${rel.total}*`);
    }

    // Mensal: aceita mensal, mensao, mensão, messal...
    if (/men[sz]([au]l|[ãa]o)/.test(comando) || comando === "!mensal") {
        const rel = gerarRelatorio(userId, 30);
        return msg.reply(`🗓️ *Relatório Mensal*\n\n💰 *TOTAL: R$ ${rel.total}*`);
    }

    // Anual: aceita anual, anal, anoal...
    if (/an([ou]al|al)/.test(comando) || comando === "!anual") {
        const rel = gerarRelatorio(userId, 365);
        return msg.reply(`📅 *Relatório Anual*\n\n💰 *TOTAL: R$ ${rel.total}*`);
    }

    // --- 2. COMANDO DE GASTO (Correção Gastei/Gostei) ---
    // Aceita: gastei, gostei, gastou, gasto, gaste, hastei, costei...
    if (/^(gastei|gostei|gastou|gasto|gaste|hastei|costei|gostai|gastar|custou|castei)\b/.test(comando)) {
        const partes = comando.split(" ");
        
        // Acha o valor numérico
        const valorEncontrado = partes.find(p => !isNaN(parseFloat(p.replace(',', '.'))));
        
        if (valorEncontrado) {
            // Limpa a descrição (tira palavras reservadas e sujas)
            const descricaoLimpa = partes.filter(p => 
                !/^(gast|gost|hast|cost|cust)/.test(p) && // Remove variações de gastei da descrição
                p !== valorEncontrado && 
                !PALAVRAS_IGNORADAS.includes(p)
            ).join(" ");
            
            const descricaoFinal = descricaoLimpa.length > 0 ? descricaoLimpa : "Gasto Diverso";
            
            salvarGasto(userId, valorEncontrado, descricaoFinal);

            // Resposta Bonita
            return msg.reply(`💸 *Gasto Anotado!*
(Na sua carteira pessoal)

💰 R$ ${valorEncontrado}
📝 ${descricaoFinal}`);
        }
    }
}

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    executablePath: '/snap/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  }
});

client.on("qr", qr => qrcode.generate(qr, { small: true }));
client.on("ready", () => console.log("🤖 Bot Auditivo V5 Online!"));

client.on("message", async msg => {
    if (msg.from.includes('@g.us')) return;

    if (msg.hasMedia && msg.type === "ptt") {
        try {
            const media = await msg.downloadMedia();
            const timestamp = Date.now();
            const oggPath = path.join(AUDIO_DIR, `${timestamp}.ogg`);
            const wavPath = path.join(AUDIO_DIR, `${timestamp}.wav`);
            fs.writeFileSync(oggPath, media.data, { encoding: "base64" });

            exec(`ffmpeg -y -i "${oggPath}" "${wavPath}"`, async (error) => {
                if (!error) {
                    try {
                        const formData = new FormData();
                        formData.append("audio", fs.createReadStream(wavPath));
                        const response = await axios.post("http://127.0.0.1:5000/transcrever", formData, { headers: formData.getHeaders() });
                        
                        if (response.data.texto) {
                            console.log(`🎤 Texto IA: "${response.data.texto}"`);
                            await processarComando(response.data.texto, msg);
                        }
                    } catch (e) { console.error("Erro API Python:", e.message); }
                    if (fs.existsSync(oggPath)) fs.unlinkSync(oggPath);
                    if (fs.existsSync(wavPath)) fs.unlinkSync(wavPath);
                }
            });
        } catch (e) { console.error(e); }
    } else if (msg.body) {
        await processarComando(msg.body, msg);
    }
});

client.initialize();