const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const pty = require('node-pty');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(express.json());
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));
app.use('/node_modules', express.static(path.join(__dirname, 'node_modules')));

function loadSettings() {
    const defaultSettings = {
        port: 3000,
        shells: { 'CMD': true, 'PowerShell': true, 'Git Bash': true, 'WSL': true },
        titles: { '1': 'CMD', '2': 'PowerShell', '3': 'Git Bash', '4': 'WSL' },
        useCustomTitles: false,
        defaults: { '1': 'CMD', '2': 'PowerShell', '3': 'Git Bash', '4': 'WSL' }
    };

    try {
        const settingsData = fs.readFileSync(path.join(__dirname, 'settings.json'), 'utf8');
        return JSON.parse(settingsData);
    } catch (e) {
        fs.writeFileSync(path.join(__dirname, 'settings.json'), JSON.stringify(defaultSettings, null, 2));
        return defaultSettings;
    }
}

let settings = loadSettings();

const shellPaths = {
    'CMD': 'cmd.exe',
    'PowerShell': 'powershell.exe',
    'Git Bash': 'C:\\Program Files\\Git\\bin\\bash.exe',
    'WSL': 'wsl.exe'
};

function getShellPath(name) {
    if (name === 'CMD' || name === 'PowerShell') return shellPaths[name];
    if (name === 'Git Bash' && fs.existsSync(shellPaths['Git Bash'])) return shellPaths['Git Bash'];
    if (name === 'WSL') {
        const wslPath = path.join(process.env.SystemRoot, 'System32', 'wsl.exe');
        if (fs.existsSync(wslPath)) return wslPath;
    }
    return null;
}

function isShellEnabled(name) {
    return settings.shells[name] === true && getShellPath(name);
}

app.get('/api/shells', (req, res) => {
    const currentSettings = loadSettings();
    const enabled = Object.keys(shellPaths).filter(name => 
        currentSettings.shells[name] === true && getShellPath(name)
    );
    res.json(enabled);
});

app.get('/api/settings', (req, res) => {
    res.json(loadSettings());
});

app.post('/api/settings', (req, res) => {
    try {
        const newSettings = req.body;
        fs.writeFileSync(path.join(__dirname, 'settings.json'), JSON.stringify(newSettings, null, 2));
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/exit', (req, res) => {
    res.json({ success: true });
    server.close();
    process.exit(0);
});

wss.on('connection', (ws) => {
    let ptyProcess = null;

    ws.on('message', (message) => {
        const data = JSON.parse(message);

        if (data.type === 'init') {
            const { shell, cols, rows } = data;
            const shellPath = getShellPath(shell) || 'cmd.exe';

            try {
                ptyProcess = pty.spawn(shellPath, [], {
                    name: 'xterm-color',
                    cols: cols || 80,
                    rows: rows || 24,
                    cwd: process.env.USERPROFILE,
                    env: process.env
                });

                ptyProcess.onData((data) => {
                    ws.send(JSON.stringify({ type: 'output', content: data }));
                });

                ptyProcess.onExit(({ exitCode, signal }) => {
                    ws.send(JSON.stringify({ type: 'exit', exitCode, signal }));
                });
            } catch (err) {
                ws.send(JSON.stringify({ 
                    type: 'output', 
                    content: `\r\nError launching ${shell}: ${err.message}\r\n`
                }));
            }

        } else if (data.type === 'input') {
            if (ptyProcess) {
                ptyProcess.write(data.content);
            }
        } else if (data.type === 'resize') {
            if (ptyProcess) {
                ptyProcess.resize(data.cols, data.rows);
            }
        }
    });

    ws.on('close', () => {
        if (ptyProcess) {
            ptyProcess.kill();
        }
    });
});

const PORT = settings.port || process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
