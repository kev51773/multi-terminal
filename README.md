# Multi Terminal Multiplexer

A local, web-based 2x2 terminal multiplexer for Windows.

## Features
- 2x2 grid of terminals
- Support for CMD, PowerShell, Git Bash, and WSL
- Dynamic shell switching per quadrant
- Automatic terminal resizing
- Exit button in toolbar with confirmation dialog

## Requirements
- Node.js (v14+)
- Windows (CMD, PowerShell, Git Bash, and WSL should be in your PATH)

## Setup
```bash
npm install
```

## Usage
```bash
npm start
```
Then open [http://localhost:3000](http://localhost:3000) in your browser.

Or use a launcher script to auto-open the browser:
```bash
python start.py
```
Or:
```bash
start.bat
```
