require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// ?????? ?? ???? ???????? ????????
const dirs = ['data', 'public', 'public/css', 'public/js', 'public/images', 'public/uploads'];
dirs.forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// ????? ????? ???????? ???????
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const ADS_FILE = path.join(__dirname, 'data', 'ads.json');

// ???? ??????? ???????? ?????? ?? ??????? ???????
function readData(file) {
    if (!fs.existsSync(file)) {
        fs.writeFileSync(file, JSON.stringify([], null, 2));
        return [];
    }
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return [];
    }
}

function writeData(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// ????? ???? ?????? ????????? ???????? ??? ?? ??? ???????
async function initAdmin() {
    const users = readData(USERS_FILE);
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    if (!users.find(u => u.username === adminUser)) {
        const hashedPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin@Aero2026', 10);
        users.push({
            id: 'admin-1',
            username: adminUser,
            characterName: 'AERO Administration',
            password: hashedPassword,
            role: 'admin',
            banned: false,
            createdAt: new Date().toISOString()
        });
        writeData(USERS_FILE, users);
    }
}
initAdmin();

// ??????? Express ????????
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
    secret: process.env.SESSION_SECRET || 'aero_market_secret_2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 } // ?????
}));

// ????? ??? ????? ??????? ?? ????? ??????
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'public/uploads/'),
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname).toLowerCase());
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB ??? ???? ??????
    fileFilter: (req, file, cb) => {
        const allowed = /jpeg|jpg|png|webp/;
        const ext = allowed.test(path.extname(file.originalname).toLowerCase());
        const mime = allowed.test(file.mimetype);
        if (ext && mime) return cb(null, true);
        cb(new Error('????? ??? ???? ????? ????? JPG, PNG, ?? WEBP'));
    }
});

// ???? ????? ??????? Discord Webhook
async function sendDiscordNotification(title, description, color, fields = []) {
    const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
    if (!webhookUrl || !webhookUrl.startsWith('http')) return;
    try {
        await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                embeds: [{
                    title: `AERO Market | ${title}`,
                    description,
                    color,
                    fields,
                    footer: { text: 'MTA Wanasah Time RolePlay - AERO Market' },
                    timestamp: new Date().toISOString()
                }]
            })
        });
    } catch (err) {
        console.error('Discord Webhook Error:', err.message);
    }
}

// ??????? ?????? ?? ????????? (Middlewares)
function requireAuth(req, res, next) {
    if (!req.session.userId) return res.status(401).json({ error: '??? ????? ?????? ?????' });
    const users = readData(USERS_FILE);
    const user = users.find(u => u.id === req.session.userId);
    if (!user || user.banned) {
        req.session.destroy();
        return res.status(403).json({ error: '?????? ??? ????? ?? ?????' });
    }
    req.user = user;
    next();
}

function requireAdmin(req, res, next) {
    requireAuth(req, res, () => {
        if (req.user.role !== 'admin') return res.status(403).json({ error: '??????? ??????? ??????' });
        next();
    });
}

// ==================== ?????? ???????? ====================

// ????? ???? ????
app.post('/api/register', async (req, res) => {
    const { username, characterName, password } = req.body;
    if (!username || !characterName || !password) {
        return res.status(400).json({ error: '???? ?????? ??????' });
    }
    if (password.length < 6) {
        return res.status(400).json({ error: '???? ?????? ??? ?? ???? 6 ???? ??? ?????' });
    }

    const users = readData(USERS_FILE);
    if (users.find(u => u.username.toLowerCase() === username.trim().toLowerCase())) {
        return res.status(400).json({ error: '??? ???????? ???? ??????' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = {
        id: 'user-' + Date.now(),
        username: username.trim(),
        characterName: characterName.trim(),
        password: hashedPassword,
        role: 'user',
        banned: false,
        createdAt: new Date().toISOString()
    };

    users.push(newUser);
    writeData(USERS_FILE, users);

    req.session.userId = newUser.id;
    res.json({
        message: '?? ????? ?????? ?????',
        user: { id: newUser.id, username: newUser.username, characterName: newUser.characterName, role: newUser.role }
    });
});

// ????? ??????
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    const users = readData(USERS_FILE);
    const user = users.find(u => u.username.toLowerCase() === (username || '').trim().toLowerCase());

    if (!user || !(await bcrypt.compare(password || '', user.password))) {
        return res.status(401).json({ error: '??? ???????? ?? ???? ?????? ??? ?????' });
    }
    if (user.banned) {
        return res.status(403).json({ error: '?? ??? ??? ?????? ?? ??? ???????' });
    }

    req.session.userId = user.id;
    res.json({
        message: '?? ????? ?????? ?????',
        user: { id: user.id, username: user.username, characterName: user.characterName, role: user.role }
    });
});

// ????? ??????
app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ message: '?? ????? ??????' });
});

// ??? ?????? ???????? ??????
app.get('/api/me', (req, res) => {
    if (!req.session.userId) return res.json({ user: null });
    const users = readData(USERS_FILE);
    const user = users.find(u => u.id === req.session.userId);
    if (!user || user.banned) return res.json({ user: null });
    res.json({
        user: { id: user.id, username: user.username, characterName: user.characterName, role: user.role }
    });
});

// ???? ?????? ??????
app.get('/api/seller/:id', (req, res) => {
    const users = readData(USERS_FILE);
    const seller = users.find(u => u.id === req.params.id);
    if (!seller) return res.status(404).json({ error: '?????? ??? ?????' });

    const ads = readData(ADS_FILE).filter(ad => ad.sellerId === seller.id && ad.status === 'approved');
    res.json({
        seller: {
            id: seller.id,
            username: seller.username,
            characterName: seller.characterName,
            createdAt: seller.createdAt
        },
        ads
    });
});

// ==================== ?????? ????????? ====================

// ??? ????????? ???????? ?? ????? ?? ????? ???????? ????????
app.get('/api/ads', (req, res) => {
    const { category, search, sort } = req.query;
    let ads = readData(ADS_FILE).filter(ad => ad.status === 'approved');

    if (category && category !== 'all') {
        ads = ads.filter(ad => ad.category === category);
    }
    if (search) {
        const q = search.toLowerCase();
        ads = ads.filter(ad =>
            ad.title.toLowerCase().includes(q) ||
            ad.description.toLowerCase().includes(q) ||
            ad.sellerCharacter.toLowerCase().includes(q)
        );
    }

    if (sort === 'price_asc') {
        ads.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sort === 'price_desc') {
        ads.sort((a, b) => Number(b.price) - Number(a.price));
    } else {
        ads.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    res.json(ads);
});

// ??????? ???????? ?????? (????? ???????: ?????? ??????? ??????)
app.get('/api/my-ads', requireAuth, (req, res) => {
    const ads = readData(ADS_FILE)
        .filter(ad => ad.sellerId === req.user.id)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(ads);
});

// ????? ????? ???? (???? ????? ????????)
app.post('/api/ads', requireAuth, upload.array('images', 5), async (req, res) => {
    const { category, title, price, description, contact } = req.body;
    if (!category || !title || !price || !description || !contact) {
        return res.status(400).json({ error: '???? ????? ???? ?????? ????????' });
    }

    const imagePaths = (req.files || []).map(f => '/uploads/' + f.filename);
    const ads = readData(ADS_FILE);

    const newAd = {
        id: 'ad-' + Date.now(),
        sellerId: req.user.id,
        sellerUsername: req.user.username,
        sellerCharacter: req.user.characterName,
        category,
        title: title.trim(),
        price: Number(price),
        description: description.trim(),
        contact: contact.trim(),
        images: imagePaths,
        status: 'pending', // ?? ???? ??? ?????? ???????
        rejectReason: '',
        createdAt: new Date().toISOString()
    };

    ads.push(newAd);
    writeData(ADS_FILE, ads);

    await sendDiscordNotification(
        '????? ???? ??????? ???????? ?',
        `?? ????? ????? ???? ?????? ??? ?????? ???????.`,
        0x3b82f6,
        [
            { name: '???????', value: newAd.title, inline: true },
            { name: '?????', value: newAd.category, inline: true },
            { name: '?????', value: `$${newAd.price.toLocaleString()}`, inline: true },
            { name: '??? ???????', value: newAd.sellerCharacter, inline: true },
            { name: '???????', value: newAd.contact, inline: true }
        ]
    );

    res.json({ message: '?? ????? ?????? ????? ??? ???? ??? ?????? ???????', ad: newAd });
});

// ????? ????? ?????? (???? ???????? ??? ???????)
app.put('/api/ads/:id', requireAuth, upload.array('images', 5), (req, res) => {
    const ads = readData(ADS_FILE);
    const index = ads.findIndex(a => a.id === req.params.id);
    if (index === -1) return res.status(404).json({ error: '??????? ??? ?????' });

    const ad = ads[index];
    if (ad.sellerId !== req.user.id && req.user.role !== 'admin') {
        return res.status(403).json({ error: '?? ???? ?????? ????? ??? ???????' });
    }

    const { category, title, price, description, contact } = req.body;
    ad.category = category || ad.category;
    ad.title = title ? title.trim() : ad.title;
    ad.price = price ? Number(price) : ad.price;
    ad.description = description ? description.trim() : ad.description;
    ad.contact = contact ? contact.trim() : ad.contact;

    if (req.files && req.files.length > 0) {
        ad.images = req.files.map(f => '/uploads/' + f.filename);
    }

    if (req.user.role !== 'admin') {
        ad.status = 'pending';
        ad.rejectReason = '';
    }

    ads[index] = ad;
    writeData(ADS_FILE, ads);
    res.json({ message: '?? ????? ??????? ?????', ad });
});

// ??? ?????
app.delete('/api/ads/:id', requireAuth, (req, res) => {
    let ads = readData(ADS_FILE);
    const ad = ads.find(a => a.id === req.params.id);
    if (!ad) return res.status(404).json({ error: '??????? ??? ?????' });

    if (ad.sellerId !== req.user.id && req.user.role !== 'admin') {
        return res.status(403).json({ error: '?? ???? ?????? ??? ??? ???????' });
    }

    // ??? ????? ?? ??????? ?????? ???????
    (ad.images || []).forEach(imgPath => {
        const fullPath = path.join(__dirname, 'public', imgPath);
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    });

    ads = ads.filter(a => a.id !== req.params.id);
    writeData(ADS_FILE, ads);
    res.json({ message: '?? ??? ??????? ?????' });
});

// ==================== ?????? ???? ???? ??????? ====================

app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
    const users = readData(USERS_FILE).map(({ password, ...rest }) => rest);
    const ads = readData(ADS_FILE).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const stats = {
        totalUsers: users.length,
        totalAds: ads.length,
        pendingAds: ads.filter(a => a.status === 'pending').length,
        approvedAds: ads.filter(a => a.status === 'approved').length,
        rejectedAds: ads.filter(a => a.status === 'rejected').length
    };

    res.json({ stats, users, ads });
});

// ???? ?????
app.post('/api/admin/ads/:id/approve', requireAdmin, async (req, res) => {
    const ads = readData(ADS_FILE);
    const ad = ads.find(a => a.id === req.params.id);
    if (!ad) return res.status(404).json({ error: '??????? ??? ?????' });

    ad.status = 'approved';
    ad.rejectReason = '';
    writeData(ADS_FILE, ads);

    await sendDiscordNotification(
        '?? ???? ???? ????? ?',
        `??? ???????? ??? ??????? ????? ?? ?????.`,
        0x10b981,
        [
            { name: '???????', value: ad.title, inline: true },
            { name: '?????', value: ad.category, inline: true },
            { name: '?????', value: `$${ad.price.toLocaleString()}`, inline: true },
            { name: '??????', value: ad.sellerCharacter, inline: true }
        ]
    );

    res.json({ message: '?? ???? ??????? ????? ?? ?????' });
});

// ??? ????? ?? ??? ?????
app.post('/api/admin/ads/:id/reject', requireAdmin, async (req, res) => {
    const { reason } = req.body;
    const ads = readData(ADS_FILE);
    const ad = ads.find(a => a.id === req.params.id);
    if (!ad) return res.status(404).json({ error: '??????? ??? ?????' });

    ad.status = 'rejected';
    ad.rejectReason = (reason || '?????? ???? ????? ?? ?????').trim();
    writeData(ADS_FILE, ads);

    await sendDiscordNotification(
        '?? ??? ????? ?',
        `?? ??? ??????? ?? ??? ???????.`,
        0xef4444,
        [
            { name: '???????', value: ad.title, inline: true },
            { name: '??????', value: ad.sellerCharacter, inline: true },
            { name: '??? ?????', value: ad.rejectReason, inline: false }
        ]
    );

    res.json({ message: '?? ??? ???????' });
});

// ??? / ?? ??? ?????? ?? ?????? ??????
app.post('/api/admin/users/:id/toggle-ban', requireAdmin, (req, res) => {
    const users = readData(USERS_FILE);
    const user = users.find(u => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: '???????? ??? ?????' });
    if (user.id === req.user.id) return res.status(400).json({ error: '?? ????? ??? ????' });

    user.banned = !user.banned;
    writeData(USERS_FILE, users);
    res.json({ message: user.banned ? '?? ??? ??????' : '?? ????? ??? ??????' });
});

app.post('/api/admin/users/:id/toggle-role', requireAdmin, (req, res) => {
    const users = readData(USERS_FILE);
    const user = users.find(u => u.id === req.params.id);
    if (!user) return res.status(404).json({ error: '???????? ??? ?????' });
    if (user.id === req.user.id) return res.status(400).json({ error: '?? ????? ????? ????? ?????' });

    user.role = user.role === 'admin' ? 'user' : 'admin';
    writeData(USERS_FILE, users);
    res.json({ message: `?? ????? ?????? ??? ${user.role === 'admin' ? '?????' : '????'}` });
});

// ?????? ????? ??? ???????
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err) {
        return res.status(400).json({ error: err.message || '??? ??? ?? ??????' });
    }
    next();
});

app.listen(PORT, () => {
    console.log(`=============================================`);
    console.log(`?? AERO Market is running on: http://localhost:${PORT}`);
    console.log(`=============================================`);
});