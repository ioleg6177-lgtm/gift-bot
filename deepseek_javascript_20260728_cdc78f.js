const express = require('express');
const cors = require('cors');
const axios = require('axios');
const app = express();
const PORT = process.env.PORT || 3000;

const TELEGRAM_TOKEN = 'ВАШ_ТОКЕН_ОТ_BOTFATHER';

app.use(cors());
app.use(express.json());

// ======== РЕАЛЬНЫЙ ПАРСИНГ КАНАЛА ========
async function parseChannel(channel) {
    try {
        // Получаем последние 50 сообщений из канала
        const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/getUpdates?chat_id=${channel}&limit=50`;
        const response = await axios.get(url);
        const messages = response.data.result || [];

        const gifts = [];
        for (const msg of messages) {
            const text = msg.channel_post?.text || msg.message?.text || '';
            if (!text) continue;

            // Парсим формат как на скриншоте
            const lines = text.split('\n').filter(line => line.trim());
            if (lines.length < 4) continue;

            const name = lines[0].trim();
            const stats = lines[1].match(/([\d.]+K?)\s+([\d.]+)\s+([\d.]+%)/);
            if (!stats) continue;

            gifts.push({
                name: name,
                volume: stats[1],
                price: stats[2] + ' TON',
                change: stats[3],
                source: lines[2]?.trim() || channel,
                dates: lines[3]?.trim() || '',
                raw: text
            });
        }
        return gifts;
    } catch (e) {
        console.error('Ошибка парсинга:', e.message);
        return [];
    }
}

// ======== API ДЛЯ МИНИ-АПП ========
app.get('/gifts', async (req, res) => {
    // Парсим каналы (бот должен быть админом!)
    const channels = ['@digest', '@ton_gifts'];
    let allGifts = [];

    for (const channel of channels) {
        const gifts = await parseChannel(channel);
        allGifts = allGifts.concat(gifts);
    }

    res.json(allGifts);
});

// ======== ФРОНТЕНД (Mini App) ========
app.get('/', (req, res) => {
    res.send(`
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>🎁 Подарки TON</title>
    <script src="https://telegram.org/js/telegram-web-app.js"></script>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, sans-serif; padding: 16px; background: #0d0d0d; color: white; min-height: 100vh; }
        .header { text-align: center; margin-bottom: 20px; }
        .header h1 { font-size: 24px; background: linear-gradient(135deg, #ff6b6b, #ffd93d); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
        .header p { color: #888; font-size: 14px; }
        .search-box { display: flex; gap: 10px; margin-bottom: 20px; }
        .search-box input { flex: 1; padding: 12px; border: none; border-radius: 12px; background: #1a1a2e; color: white; font-size: 16px; }
        .search-box input::placeholder { color: #666; }
        .search-box button { padding: 12px 24px; border: none; border-radius: 12px; background: #4CAF50; color: white; font-weight: bold; cursor: pointer; }
        .gift-card { background: #1a1a2e; border-radius: 16px; padding: 16px; margin-bottom: 12px; border-left: 4px solid #4CAF50; }
        .gift-card .name { font-size: 18px; font-weight: bold; margin-bottom: 8px; }
        .gift-card .stats { display: flex; gap: 20px; flex-wrap: wrap; font-size: 14px; color: #aaa; }
        .gift-card .stats .price { color: #ffd93d; font-weight: bold; }
        .gift-card .stats .change.positive { color: #4CAF50; }
        .gift-card .stats .change.negative { color: #ff6b6b; }
        .gift-card .source { font-size: 12px; color: #666; margin-top: 8px; }
        .gift-card .btn-buy { display: inline-block; margin-top: 10px; background: #0088cc; color: white; padding: 6px 16px; border-radius: 20px; text-decoration: none; font-size: 13px; }
        .loading { text-align: center; padding: 40px; color: #666; }
        .filter-bar { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
        .filter-bar button { padding: 6px 16px; border: 1px solid #333; border-radius: 20px; background: transparent; color: #aaa; cursor: pointer; font-size: 12px; }
        .filter-bar button.active { background: #4CAF50; border-color: #4CAF50; color: white; }
        .update-time { text-align: center; color: #444; font-size: 12px; margin-top: 16px; padding-top: 16px; border-top: 1px solid #1a1a2e; }
    </style>
</head>
<body>
    <div class="header">
        <h1>🎁 Крипто-подарки TON</h1>
        <p>Актуальные данные из @digest и @ton_gifts</p>
    </div>
    <div class="search-box">
        <input type="text" id="query" placeholder="Поиск по названию..." />
        <button onclick="search()">🔍 Найти</button>
    </div>
    <div class="filter-bar">
        <button class="active" onclick="filterAll()">Все</button>
        <button onclick="filterPositive()">📈 Рост</button>
        <button onclick="filterNegative()">📉 Падение</button>
    </div>
    <div id="results"></div>
    <div id="loading" class="loading" style="display:none;">⏳ Загрузка данных...</div>
    <div class="update-time" id="updateTime">🔄 Обновлено: только что</div>

    <script>
        const tg = window.Telegram.WebApp;
        tg.expand();
        let allGifts = [];

        async function loadGifts() {
            document.getElementById('loading').style.display = 'block';
            try {
                const resp = await fetch('/gifts');
                const data = await resp.json();
                allGifts = data;
                renderGifts(allGifts);
                document.getElementById('updateTime').textContent = '🔄 Обновлено: ' + new Date().toLocaleTimeString();
            } catch (e) {
                document.getElementById('results').innerHTML = '<div class="loading">❌ Ошибка загрузки данных</div>';
            }
            document.getElementById('loading').style.display = 'none';
        }

        function renderGifts(gifts) {
            const container = document.getElementById('results');
            container.innerHTML = '';
            if (!gifts || gifts.length === 0) {
                container.innerHTML = '<div class="loading">😕 Подарков не найдено</div>';
                return;
            }
            gifts.forEach(g => {
                const isPositive = g.change && g.change.includes('+');
                const div = document.createElement('div');
                div.className = 'gift-card';
                div.innerHTML = \`
                    <div class="name">\${g.name}</div>
                    <div class="stats">
                        <span>📊 Объём: \${g.volume}</span>
                        <span class="price">💰 \${g.price}</span>
                        <span class="change \${isPositive ? 'positive' : 'negative'}">\${g.change || '0%'}</span>
                    </div>
                    <div class="source">📡 Источник: \${g.source || 'неизвестен'}</div>
                    <a href="https://t.me/\${g.source?.replace('@', '') || 'digest'}" class="btn-buy" target="_blank">📨 Открыть в Telegram</a>
                \`;
                container.appendChild(div);
            });
        }

        function search() {
            const query = document.getElementById('query').value.trim().toLowerCase();
            if (!query) { renderGifts(allGifts); return; }
            const filtered = allGifts.filter(g => g.name.toLowerCase().includes(query));
            renderGifts(filtered);
        }

        function filterAll() {
            document.querySelectorAll('.filter-bar button').forEach(b => b.classList.remove('active'));
            document.querySelector('.filter-bar button:first-child').classList.add('active');
            renderGifts(allGifts);
        }

        function filterPositive() {
            document.querySelectorAll('.filter-bar button').forEach(b => b.classList.remove('active'));
            document.querySelector('.filter-bar button:nth-child(2)').classList.add('active');
            renderGifts(allGifts.filter(g => g.change && g.change.includes('+')));
        }

        function filterNegative() {
            document.querySelectorAll('.filter-bar button').forEach(b => b.classList.remove('active'));
            document.querySelector('.filter-bar button:nth-child(3)').classList.add('active');
            renderGifts(allGifts.filter(g => g.change && g.change.includes('-')));
        }

        document.getElementById('query').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') search();
        });

        // Загружаем при старте
        loadGifts();

        // Автообновление каждые 30 секунд
        setInterval(loadGifts, 30000);
    </script>
</body>
</html>
    `);
});

// ======== WEBHOOK ========
app.post(`/webhook/${TELEGRAM_TOKEN}`, async (req, res) => {
    try {
        const { message } = req.body;
        if (!message) return res.sendStatus(200);

        await axios.post(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
            chat_id: message.chat.id,
            text: '🎁 Крипто-подарки TON:\nАктуальные цены из @digest и @ton_gifts',
            reply_markup: {
                inline_keyboard: [[{
                    text: '📊 Открыть каталог',
                    web_app: { url: 'https://' + req.get('host') }
                }]]
            }
        });
        res.sendStatus(200);
    } catch (e) {
        res.sendStatus(500);
    }
});

app.listen(PORT, () => {
    console.log(`🚀 Бот запущен: http://localhost:${PORT}`);
    console.log(`📡 Webhook: /webhook/${TELEGRAM_TOKEN}`);
});