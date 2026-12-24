// Integration pilot for the server and network. The six-pair study uses the team runner.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright-core');

const transportOnly = process.argv.includes('--transport-only');
const root = fs.mkdtempSync('/results/server-pilot-');
const spki = fs.readFileSync('/tmp/d3-tls/spki', 'utf8');
const certHash = [...createHash('sha256').update(fs.readFileSync('/tmp/d3-tls/cert.der')).digest()];
const write = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
const netem = mode => execFileSync('d3-netem', [mode], { encoding: 'utf8' });

function networkSnapshot(dir, stage, mode) {
    const report = netem('status');
    fs.writeFileSync(path.join(dir, 'network-' + stage + '.txt'), report);
    if (mode === 'off') return 0;
    const match = report.match(/qdisc netem 20:[^\n]+\n\s*Sent \d+ bytes (\d+) pkt/);
    if (!match) throw Error('Missing netem counters on lo');
    return Number(match[1]);
}

async function probe({ protocol, count, certHash }) {
    const clock = new WebSocket('wss://127.0.0.1:8443/clock-stream');
    await new Promise((resolve, reject) => {
        clock.onopen = resolve;
        clock.onerror = () => reject(Error('Control clock failed to open'));
    });
    async function calibrate() {
        const samples = [];
        for (let i = 0; i < 20; i++) {
            const response = new Promise(resolve => { clock.onmessage = resolve; });
            const c0 = performance.now();
            clock.send('t');
            const message = await response;
            const c3 = performance.now();
            const { s1, s2 } = JSON.parse(message.data);
            samples.push({ c0, s1, s2, c3, r: c3 - c0 - (s2 - s1), offset: (s1 - c0 + s2 - c3) / 2 });
        }
        const best = samples.filter(s => s.r >= 0).sort((a, b) => a.r - b.r)[0];
        if (!best || best.r > 4) throw Error('Clock calibration failed: ' + JSON.stringify(samples));
        return { best, samples };
    }
    const before = await calibrate();
    const workload = new Uint8Array(count * 100);
    const payloads = Array.from({ length: count }, (_, id) => {
        const bytes = workload.subarray(id * 100, (id + 1) * 100);
        new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(0, id);
        for (let j = 0; j < 96; j++) bytes[4 + j] = id + j;
        return bytes;
    });
    const digest = await crypto.subtle.digest('SHA-256', workload);
    const payloadHash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
    const open = performance.now();
    let connection;
    if (protocol === 'ws') {
        connection = new WebSocket('wss://127.0.0.1:4443/ws');
        await new Promise((resolve, reject) => {
            connection.onopen = resolve;
            connection.onerror = () => reject(Error('WSS open failed'));
        });
    } else {
        connection = new WebTransport('https://127.0.0.1:4443/wt', {
            serverCertificateHashes: [{ algorithm: 'sha-256', value: new Uint8Array(certHash) }]
        });
        await connection.ready;
    }
    const ready = performance.now();
    const pending = [];
    const client = [];
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    for (const [id, payload] of payloads.entries()) {
        const due = ready + 100 + id * 10;
        while (performance.now() < due) await wait(due - performance.now());
        const row = { id, due_ms: due, send_ms: performance.now() };
        client.push(row);
        if (protocol === 'ws') connection.send(payload);
        else pending.push((async () => {
            const stream = await connection.createUnidirectionalStream();
            const writer = stream.getWriter();
            await writer.write(payload);
            await writer.close();
        })().catch(err => { row.error = String(err); }));
    }
    const cutoff = client.at(-1).send_ms + 5000;
    await wait(Math.max(0, cutoff - performance.now()));
    connection.close();
    await Promise.all(pending);
    const after = await calibrate();
    clock.close();
    if (Math.abs(before.best.offset - after.best.offset) > 2) throw Error('Clock drift exceeded 2 ms');
    return { client, open, ready, cutoff, before, after, payloadHash };
}

async function run(mode, protocol) {
    const dir = path.join(root, mode, protocol);
    fs.mkdirSync(dir, { recursive: true });
    const fd = fs.openSync(path.join(dir, 'server.txt'), 'wx');
    const server = spawn('d3-server', [dir], { stdio: ['ignore', fd, fd] });
    fs.closeSync(fd);
    const stopped = new Promise(resolve => server.once('exit', resolve));
    let browser;
    let sample;
    let timer;
    const count = mode === 'loss' ? 1000 : 100;
    try {
        browser = await chromium.launch({ executablePath: chromium.executablePath(),
            args: ['--ignore-certificate-errors-spki-list=' + spki] });
        const page = await browser.newPage();
        await page.goto('https://127.0.0.1:8443');
        const initial = transportOnly ? 0 : networkSnapshot(dir, 'before', mode);
        const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Pilot timed out')), 45000); });
        sample = await Promise.race([page.evaluate(probe, { protocol, count, certHash }), timeout]);
        if (!transportOnly) {
            const final = networkSnapshot(dir, 'after', mode);
            if (mode !== 'off' && final <= initial) throw Error('No packets reached netem');
        }
    } finally {
        clearTimeout(timer);
        if (browser) await browser.close();
        server.kill('SIGTERM');
        const code = await stopped;
        if (code !== 0) throw Error('Server failed, inspect ' + path.join(dir, 'server.txt'));
    }
    write(path.join(dir, 'clock.json'), { before: sample.before, after: sample.after });
    fs.writeFileSync(path.join(dir, 'client.jsonl'), sample.client.map(row => JSON.stringify(row)).join('\n') + '\n');
    const rows = fs.readFileSync(path.join(dir, 'server.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
    if (rows.length !== count || new Set(rows.map(r => r.id)).size !== count ||
        rows.some(r => !r.valid || r.bytes !== 100 || r.protocol !== protocol || r.id >= count) ||
        sample.client.some(r => r.error)) throw Error('Payload validation failed: ' + dir);
    if (protocol === 'wt' && new Set(rows.map(r => r.stream_id)).size !== count) throw Error('Expected distinct stream IDs');
    const offset = (sample.before.best.offset + sample.after.best.offset) / 2;
    const latencies = rows.map(r => r.recv_ms - sample.client[r.id].send_ms - offset).sort((a,b) => a-b);
    const median = (latencies[(count-1)>>1] + latencies[count>>1]) / 2;
    const schedule = sample.client.map(r => r.send_ms - r.due_ms).sort((a, b) => a - b);
    const result = { kind: 'pilot', protocol, mode, count, median_ms: median, setup_ms: sample.ready-sample.open,
        cutoff_server_ms: sample.cutoff + offset, offset_ms: offset, payload_sha256: sample.payloadHash,
        schedule_lag_p95_ms: schedule[Math.ceil(0.95 * count) - 1] };
    write(path.join(dir, 'run.json'), result);
    console.log(JSON.stringify(result));
    return median;
}

async function main() {
    const manifest = { kind: 'pilot', transportOnly, kernel: execFileSync('uname', ['-r'], { encoding:'utf8' }).trim(),
        chromium: execFileSync(chromium.executablePath(), ['--version'], {encoding:'utf8'}).trim(),
        node: process.version, playwright:require('playwright-core/package.json').version,
        tc:execFileSync('tc',['-V'],{encoding:'utf8'}).trim() };
    write(path.join(root, 'manifest.json'), manifest);
    console.log(root, manifest);
    try {
        const base = {};
        for (const mode of transportOnly ? ['off'] : ['off','delay','loss']) {
            if (!transportOnly) netem(mode);
            for (const protocol of ['ws','wt']) {
                const median = await run(mode, protocol);
                if (mode === 'off') base[protocol] = median;
                if (mode === 'delay' && Math.abs(median - base[protocol] - 100) > 10)
                    throw Error(protocol + ' failed the 90–110 ms delay check');
            }
        }
    } finally {
        if (!transportOnly) netem('off');
    }
}

main().then(() => write(path.join(root, 'status.json'), { status: 'passed' })).catch(error => {
    write(path.join(root, 'status.json'), { status: 'failed', error: error.message });
    console.error(error);
    process.exitCode = 1;
});
