const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const pty = require('node-pty');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));
app.use('/node_modules', express.static(path.join(__dirname, 'node_modules')));

// Back to the original working paths
const shellPaths = {
    'CMD': 'cmd.exe',
    'PowerShell': 'powershell.exe',
    'Git Bash': 'C:\\Program Files\\Git\\bin\\bash.exe',
    'WSL': 'wsl.exe'
};

// Filter out shells that don't exist
const verifiedShells = {};
Object.entries(shellPaths).forEach(([name, shellPath]) => {
    if (name === 'CMD' || name === 'PowerShell') {
        verifiedShells[name] = shellPath;
    } else if (fs.existsSync(shellPath)) {
        verifiedShells[name] = shellPath;
    } else if (name === 'WSL') {
        const wslPath = path.join(process.env.SystemRoot, 'System32', 'wsl.exe');
        if (fs.existsSync(wslPath)) verifiedShells[name] = 'wsl.exe';
    }
});

app.get('/api/shells', (req, res) => {
    res.json(Object.keys(verifiedShells));
});

wss.on('connection', (ws) => {
    let ptyProcess = null;

    ws.on('message', (message) => {
        const data = JSON.parse(message);

        if (data.type === 'init') {
            const { shell, cols, rows } = data;
            const shellPath = verifiedShells[shell] || 'cmd.exe';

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

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
