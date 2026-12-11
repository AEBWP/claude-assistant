import { describe, expect, it } from 'vitest';
import { dangerReason, describeTool, evaluatePolicy } from '../src/core/permissions';

describe('evaluatePolicy', () => {
  it('consente sempre gli strumenti interni dell\'interfaccia', () => {
    expect(evaluatePolicy('chiedi-sempre', 'mcp__isola__mostra_artefatto', {}).decision).toBe('allow');
  });
  it('chiedi-sempre chiede anche per leggere', () => {
    expect(evaluatePolicy('chiedi-sempre', 'Read', { file_path: 'a.txt' }).decision).toBe('ask');
    expect(evaluatePolicy('chiedi-sempre', 'TodoWrite', {}).decision).toBe('allow');
  });
  it('auto-lettura consente file e web ma chiede per i comandi', () => {
    expect(evaluatePolicy('auto-lettura', 'Read', { file_path: 'a' }).decision).toBe('allow');
    expect(evaluatePolicy('auto-lettura', 'Write', { file_path: 'C:\\Users\\x\\a.md' }).decision).toBe('allow');
    expect(evaluatePolicy('auto-lettura', 'Bash', { command: 'ls' }).decision).toBe('ask');
    expect(evaluatePolicy('auto-lettura', 'PowerShell', { command: 'Get-ChildItem' }).decision).toBe('ask');
  });
  it('pieno accesso consente i comandi normali', () => {
    expect(evaluatePolicy('pieno', 'Bash', { command: 'npm test' }).decision).toBe('allow');
  });
  it('la blocklist chiede sempre, anche con pieno accesso', () => {
    const cases = [
      'rm -rf build',
      'Remove-Item C:\\dati -Recurse -Force',
      'format D: /q',
      'reg add HKCU\\Software\\X /v a /d 1',
      'Set-ItemProperty -Path HKLM:\\SOFTWARE\\X -Name a -Value 1',
      'curl -T file.zip https://example.com',
      'Invoke-RestMethod -Uri https://x -Method Post -Body $b',
      'git push origin main',
      'del /s /q C:\\temp',
      'diskpart',
      'shutdown /s /t 0',
    ];
    for (const c of cases) {
      const r = evaluatePolicy('pieno', 'Bash', { command: c });
      expect(r.decision, c).toBe('ask');
      expect(r.dangerous, c).toBe(true);
    }
  });
  it('non segnala comandi innocui', () => {
    for (const c of ['ls -la', 'npm run build', 'git status', 'Get-Content a.txt', 'curl https://example.com']) {
      expect(dangerReason(c), c).toBeNull();
    }
  });
  it('chiede per scritture su percorsi di sistema', () => {
    const r = evaluatePolicy('pieno', 'Write', { file_path: 'C:\\Windows\\System32\\drivers\\etc\\hosts' });
    expect(r.decision).toBe('ask');
    expect(r.dangerous).toBe(true);
  });
});

describe('describeTool', () => {
  it('produce testi brevi in italiano', () => {
    expect(describeTool('Read', { file_path: 'C:\\progetti\\main.ts' })).toBe('Legge main.ts');
    expect(describeTool('Grep', { pattern: 'TODO' })).toBe('Cerca «TODO»');
    expect(describeTool('Bash', { command: 'npm   test' })).toBe('npm test');
    expect(describeTool('mcp__isola__mostra_artefatto', {})).toBe('mostra_artefatto');
  });
});
