const terminals = {};

function fitAllTerminals() {
    Object.values(terminals).forEach(t => {
        t.fitAddon.fit();
        const dims = t.fitAddon.proposeDimensions();
        if (dims && t.socket && t.socket.readyState === WebSocket.OPEN) {
            t.socket.send(JSON.stringify({ type: 'resize', cols: dims.cols, rows: dims.rows }));
        }
    });
}

function initTerminal(id) {
    const container = document.getElementById(`terminal-${id}`);
    const select = document.querySelector(`.shell-select[data-id="${id}"]`);
    const titleSpan = document.querySelector(`.terminal-title[data-id="${id}"]`);
    const copyBtn = document.querySelector(`.copy-btn[data-id="${id}"]`);
    const pasteBtn = document.querySelector(`.paste-btn[data-id="${id}"]`);
    
    const term = new Terminal({
        cursorBlink: true,
        fontSize: 14,
        fontFamily: 'Consolas, "Courier New", monospace',
        theme: {
            background: '#000000'
        }
    });

    const fitAddon = new FitAddon.FitAddon();
    term.loadAddon(fitAddon);
    term.open(container);
    fitAddon.fit();

    // Centralized send function to handle broadcasting
    function sendToShell(text) {
        const broadcastToggle = document.getElementById('broadcast-toggle');
        if (broadcastToggle && broadcastToggle.checked) {
            Object.values(terminals).forEach(t => {
                if (t.socket && t.socket.readyState === WebSocket.OPEN) {
                    t.socket.send(JSON.stringify({ type: 'input', content: text }));
                }
            });
        } else {
            const s = terminals[id].socket;
            if (s && s.readyState === WebSocket.OPEN) {
                s.send(JSON.stringify({ type: 'input', content: text }));
            }
        }
    }

    terminals[id] = { term, fitAddon, socket: null, customTitle: null };

    copyBtn.addEventListener('click', () => {
        if (term.hasSelection()) {
            const text = term.getSelection();
            navigator.clipboard.writeText(text).then(() => {
                term.clearSelection();
            });
        } else {
            navigator.clipboard.writeText('');
        }
    });

    pasteBtn.addEventListener('click', () => {
        navigator.clipboard.readText().then(text => {
            if (text) {
                sendToShell(text);
            }
        });
    });

    titleSpan.addEventListener('click', () => {
        const newTitle = prompt('Enter a title for this terminal:', titleSpan.textContent);
        if (newTitle !== null && newTitle.trim() !== '') {
            titleSpan.textContent = newTitle.trim();
            terminals[id].customTitle = newTitle.trim();
        }
    });

    // Capture ALL data (typing and native xterm pastes)
    term.onData(data => {
        // Filter out the raw Ctrl+V control character (\x16)
        // This prevents the '^V' text from appearing in CMD/GitBash/WSL.
        // The actual pasted text will be sent in a separate onData call 
        // triggered by xterm's native paste handling.
        if (data === '\x16') return;
        
        sendToShell(data);
    });

    // Handle Copy (Ctrl+C) and Paste (Ctrl+V)
    term.attachCustomKeyEventHandler(event => {
        if (event.type !== 'keydown') return true;
        
        // If text is selected, Ctrl+C copies it.
        // If NO text is selected, Ctrl+C is sent as an interrupt signal to the shell.
        if (event.ctrlKey && event.code === 'KeyC' && term.hasSelection()) {
            const text = term.getSelection();
            navigator.clipboard.writeText(text).then(() => {
                term.clearSelection();
            });
            return false; 
        }

        // Ctrl+V: read clipboard and send to shell
        if (event.ctrlKey && event.code === 'KeyV') {
            navigator.clipboard.readText().then(text => {
                if (text) {
                    sendToShell(text);
                }
            }).catch(() => {
                // Clipboard API denied — fall back to nothing
            });
            return false; // prevent xterm from emitting \x16
        }

        return true;
    });

    function connect() {
        if (terminals[id].socket) {
            terminals[id].socket.close();
        }

        const exitedOpt = select.querySelector('.exited-option');
        if (exitedOpt) exitedOpt.remove();
        
        term.reset();
        const shell = select.value;
        
        let titleToShow = shell;
        if (terminals[id].customTitle) {
            titleToShow = terminals[id].customTitle;
        } else if (settings.useCustomTitles && settings.titles && settings.titles[id]) {
            titleToShow = settings.titles[id];
        }
        titleSpan.textContent = titleToShow;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(`${protocol}//${window.location.host}`);
        
        terminals[id].socket = socket;

        socket.onopen = () => {
            const dims = fitAddon.proposeDimensions();
            socket.send(JSON.stringify({
                type: 'init',
                shell: shell,
                cols: dims ? dims.cols : 80,
                rows: dims ? dims.rows : 24
            }));
        };

        socket.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (data.type === 'output') {
                term.write(data.content);
            } else if (data.type === 'exit') {
                term.write('\r\n[Process exited]');
                if (!Array.from(select.options).some(opt => opt.value === 'Exited')) {
                    const opt = document.createElement('option');
                    opt.value = 'Exited';
                    opt.text = 'Exited';
                    opt.disabled = true;
                    opt.selected = true;
                    opt.className = 'exited-option';
                    select.add(opt);
                }
            }
        };
    }

    term.onResize(size => {
        const s = terminals[id].socket;
        if (s && s.readyState === WebSocket.OPEN) {
            s.send(JSON.stringify({ type: 'resize', cols: size.cols, rows: size.rows }));
        }
    });

    select.addEventListener('change', () => {
        if (!terminals[id].customTitle) {
            titleSpan.textContent = select.value;
        }
        connect();
    });
    connect();
}

let settings = { shells: {}, defaults: {} };

window.addEventListener('load', async () => {
    let availableShells = ['CMD', 'PowerShell', 'Git Bash', 'WSL'];
    try {
        const [shellsRes, settingsRes] = await Promise.all([
            fetch('/api/shells'),
            fetch('/api/settings')
        ]);
        const shellsText = await shellsRes.text();
        console.log('API /shells returned:', shellsText);
        availableShells = JSON.parse(shellsText);
        settings = await settingsRes.json();
    } catch (e) {
        console.log('Error fetching shells:', e);
        settings = { shells: { 'CMD': true, 'PowerShell': true, 'Git Bash': true, 'WSL': true }, defaults: {} };
    }

    const allSelects = document.querySelectorAll('.shell-select, #set-all-select');
    allSelects.forEach(select => {
        availableShells.forEach(shell => {
            const opt = document.createElement('option');
            opt.value = shell;
            opt.text = shell;
            select.add(opt);
        });
    });

    for (let i = 1; i <= 4; i++) {
        const select = document.querySelector(`.shell-select[data-id="${i}"]`);
        const defaultShell = settings.defaults && settings.defaults[i];
        select.value = availableShells.includes(defaultShell) ? defaultShell : availableShells[0];
        initTerminal(i);
    }

    setTimeout(fitAllTerminals, 100);

    const setAllSelect = document.getElementById('set-all-select');
    setAllSelect.addEventListener('change', () => {
        const selectedShell = setAllSelect.value;
        if (!selectedShell) return;
        document.querySelectorAll('.shell-select').forEach(select => {
            select.value = selectedShell;
            select.dispatchEvent(new Event('change'));
        });
        setTimeout(() => { setAllSelect.value = ""; }, 500);
    });

    const saveBtn = document.getElementById('save-settings-btn');
    saveBtn.addEventListener('click', async () => {
        const currentSettings = {
            port: settings.port || 3000,
            shells: settings.shells,
            titles: {},
            useCustomTitles: false,
            defaults: {}
        };
        
        for (let i = 1; i <= 4; i++) {
            const select = document.querySelector(`.shell-select[data-id="${i}"]`);
            currentSettings.defaults[i] = select.value;
            const titleSpan = document.querySelector(`.terminal-title[data-id="${i}"]`);
            currentSettings.titles[i] = titleSpan.textContent;
            if (terminals[i].customTitle) {
                currentSettings.useCustomTitles = true;
            }
        }
        
        await fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(currentSettings)
        });
        location.reload();
    });

    const exitBtn = document.getElementById('exit-btn');
    exitBtn.addEventListener('click', () => {
        if (confirm('Are you sure you want to exit the server?')) {
            fetch('/api/exit', { method: 'POST' })
                .then(() => {
                    window.close();
                })
                .catch(() => {
                    window.close();
                });
        }
    });

    const resetBtn = document.getElementById('reset-settings-btn');
    resetBtn.addEventListener('click', async () => {
        const resetSettings = {
            port: settings.port || 3000,
            shells: { 'CMD': true, 'PowerShell': true, 'Git Bash': true, 'WSL': true },
            titles: { '1': 'CMD', '2': 'PowerShell', '3': 'Git Bash', '4': 'WSL' },
            useCustomTitles: false,
            defaults: { '1': 'CMD', '2': 'PowerShell', '3': 'Git Bash', '4': 'WSL' }
        };
        
        await fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(resetSettings)
        });
        location.reload();
    });
});

window.addEventListener('resize', () => {
    fitAllTerminals();
});
