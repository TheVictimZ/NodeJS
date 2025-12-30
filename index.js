const express = require('express');
const axios = require('axios');
const CryptoJS = require("crypto-js");
const https = require('https');

const app = express();
const PORT = 8989;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const instance = axios.create({
    httpsAgent: new https.Agent({  
        rejectUnauthorized: false
    }),
    timeout: 15000 // Menghindari request menggantung terlalu lama
});

function solveAntibot(html) {
    try {
        const matches = html.match(/toNumbers\("([a-f0-9]+)"\)/g);
        if (!matches || matches.length < 3) return null;

        const a = matches[0].match(/"([a-f0-9]+)"/)[1];
        const b = matches[1].match(/"([a-f0-9]+)"/)[1];
        const c = matches[2].match(/"([a-f0-9]+)"/)[1];

        const key = CryptoJS.enc.Hex.parse(a);
        const iv = CryptoJS.enc.Hex.parse(b);
        const ciphertext = CryptoJS.enc.Hex.parse(c);

        const decrypted = CryptoJS.AES.decrypt(
            { ciphertext: ciphertext },
            key,
            { iv: iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.NoPadding }
        );

        return decrypted.toString(CryptoJS.enc.Hex);
    } catch (e) {
        return null;
    }
}

// --- ENDPOINT UNTUK MONITORING STATUS ---
app.get('/status', async (req, res) => {
    const { target } = req.query;
    if (!target) return res.status(400).send("Target URL is required for monitoring");

    try {
        const targetUrl = target.startsWith('http') ? target : `https://${target}`;
        
        // Coba tembus antibot
        const firstResponse = await instance.get(targetUrl, { headers: { 'User-Agent': UA } });
        const cookieValue = solveAntibot(firstResponse.data);
        
        // Verifikasi apakah website benar-benar bisa diakses
        const finalResponse = await instance.get(targetUrl, {
            headers: {
                'User-Agent': UA,
                'Cookie': cookieValue ? `__test=${cookieValue}` : ""
            }
        });

        // Jika sampai sini, berarti InfinityFree UP
        res.status(200).json({
            status: "UP",
            message: "Successfully connected to InfinityFree",
            target: targetUrl,
            http_code: finalResponse.status
        });

    } catch (error) {
        console.error(`[MONITOR] Failure on ${target}: ${error.message}`);
        
        // Kirim status 502 (Bad Gateway) agar UptimeRobot mencatat sebagai DOWN
        res.status(502).json({
            status: "DOWN",
            message: "InfinityFree is unreachable or returned an error",
            error: error.message
        });
    }
});

// --- ENDPOINT API UTAMA (BRIDGE) ---
app.get('/api', async (req, res) => {
    const { target, ...params } = req.query;
    if (!target) return res.status(400).send("Target URL is required");

    try {
        const targetUrl = target.startsWith('http') ? target : `https://${target}`;
        const firstResponse = await instance.get(targetUrl, { headers: { 'User-Agent': UA } });
        const cookieValue = solveAntibot(firstResponse.data);
        
        const finalResponse = await instance.get(targetUrl, {
            params: params,
            headers: {
                'User-Agent': UA,
                'Cookie': cookieValue ? `__test=${cookieValue}` : ""
            }
        });

        res.send(finalResponse.data);
    } catch (error) {
        console.error("--- DETAIL ERROR ---");
        console.error(error.message);
        res.status(500).send("Error: " + error.message);
    }
});

app.listen(PORT, () => console.log(`Bridge API & Monitor running on port ${PORT}`));