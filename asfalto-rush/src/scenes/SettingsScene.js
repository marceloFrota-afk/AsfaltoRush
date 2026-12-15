// =============================================================
// SettingsScene — áudio, acessibilidade e saves locais.
// ◀ ▶ ou ENTER alteram valores. ESC volta.
// =============================================================
import { SCENES, GAME_WIDTH, GAME_HEIGHT, FONT, UI_COLORS } from '../config/gameConfig.js';
import { InputManager } from '../systems/InputManager.js';
import { StorageManager } from '../systems/StorageManager.js';
import { AudioManager, MusicManager } from '../systems/AudioManager.js';
import { MenuList } from '../ui/MenuList.js';
import { pixelText, panel, footerHint, prepareCamera } from '../ui/UIFactory.js';

const SHAKE_MODES = ['normal', 'reduced', 'off'];
const SHAKE_LABEL = { normal: 'NORMAL', reduced: 'REDUZIDO', off: 'DESLIGADO' };
const onOff = (v) => (v ? 'ON' : 'OFF');

export class SettingsScene extends Phaser.Scene {
  constructor() { super(SCENES.SETTINGS); }

  create() {
    prepareCamera(this);
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x14121f);
    panel(this, GAME_WIDTH / 2, 182, 420, 300);
    pixelText(this, GAME_WIDTH / 2, 22, 'CONFIGURAÇÕES', { size: FONT.MEDIUM, color: UI_COLORS.ACCENT });

    const S = () => StorageManager.getSettings();
    const set = (patch) => { StorageManager.updateSettings(patch); AudioManager.applySettings(); };
    const toggle = (key) => () => set({ [key]: !S()[key] });
    const vol = (d) => () => set({ masterVolume: Math.round(Phaser.Math.Clamp(S().masterVolume + d, 0, 1) * 10) / 10 });
    const shake = (d) => () => {
      const i = SHAKE_MODES.indexOf(S().shake);
      set({ shake: SHAKE_MODES[(i + d + SHAKE_MODES.length) % SHAKE_MODES.length] });
    };
    this.confirmReset = false;
    this.importDialog = null;

    this.inputs = new InputManager(this);
    this.menu = new MenuList(this, GAME_WIDTH / 2, 56, [
      { label: () => `MÚSICA: ${onOff(S().musicOn)}`, onLeft: toggle('musicOn'), onRight: toggle('musicOn') },
      { label: () => `EFEITOS SONOROS: ${onOff(S().sfxOn)}`, onLeft: toggle('sfxOn'), onRight: toggle('sfxOn') },
      { label: () => `VOLUME: < ${Math.round(S().masterVolume * 100)}% >`, onLeft: vol(-0.1), onRight: vol(0.1) },
      { label: () => `TREMOR DE TELA: ${SHAKE_LABEL[S().shake]}`, onLeft: shake(-1), onRight: shake(1) },
      { label: () => `ALTO CONTRASTE: ${onOff(S().highContrast)}`, onLeft: toggle('highContrast'), onRight: toggle('highContrast') },
      { label: () => `PARTÍCULAS/RASTRO: ${onOff(S().particles)}`, onLeft: toggle('particles'), onRight: toggle('particles') },
      { label: () => `FLASHES DE TELA: ${onOff(S().flashes)}`, onLeft: toggle('flashes'), onRight: toggle('flashes') },
      { label: () => `MOSTRAR FPS: ${onOff(S().showFps)}`, onLeft: toggle('showFps'), onRight: toggle('showFps') },
      {
        label: () => (this.confirmReset ? 'CONFIRMAR? ENTER APAGA' : 'APAGAR RECORDES'),
        onSelect: () => {
          if (!this.confirmReset) { this.confirmReset = true; return; }
          StorageManager.resetRecords();
          this.confirmReset = false;
          this.toast('RECORDES APAGADOS');
        }
      },
      { label: 'SAVES', disabled: true },
      { label: 'EXPORTAR SAVE', onSelect: () => this._exportSave() },
      { label: 'IMPORTAR SAVE', onSelect: () => this._chooseSaveFile() },
      { label: 'VOLTAR', onSelect: () => this._back() }
    ], { inputs: this.inputs, spacing: 21, onBack: () => this._back() });

    footerHint(this, '< > ALTERAR   ENTER SELECIONAR   ESC VOLTAR');
    this.menu.texts[9].setColor(UI_COLORS.INFO);
    this.toastT = pixelText(this, GAME_WIDTH / 2, 320, '', { color: UI_COLORS.GOOD }).setAlpha(0);
    MusicManager.play('menu');
  }

  _exportSave() {
    try {
      const contents = JSON.stringify(StorageManager.exportSave(), null, 2);
      const file = new Blob([contents], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `asfalto-rush-save-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      this.toast('SAVE EXPORTADO');
    } catch (error) {
      console.error('Falha ao exportar save:', error);
      this.toast('FALHA AO EXPORTAR SAVE');
    }
  }

  _chooseSaveFile() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.hidden = true;
    fileInput.addEventListener('change', async () => {
      const [file] = fileInput.files || [];
      fileInput.remove();
      if (!file) return;
      try {
        if (file.size > 2 * 1024 * 1024) throw new Error('O arquivo excede o limite de 2 MB.');
        const save = JSON.parse(await file.text());
        StorageManager.validateSave(save);
        this._showImportConfirmation(save);
      } catch (error) {
        console.error('Falha ao ler save:', error);
        this.toast('ARQUIVO INVÁLIDO; SAVE MANTIDO');
      }
    }, { once: true });
    fileInput.addEventListener('cancel', () => fileInput.remove(), { once: true });
    document.body.appendChild(fileInput);
    fileInput.click();
  }

  _showImportConfirmation(save) {
    const dim = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x0b0a14, 0.78)
      .setDepth(100).setInteractive();
    const modalPanel = panel(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, 500, 150).setDepth(101);
    const message = pixelText(this, GAME_WIDTH / 2, 145,
      'O save atual será substituído pelo arquivo selecionado. Deseja continuar?',
      { color: UI_COLORS.TEXT, wrap: 440 }).setDepth(102);
    const menu = new MenuList(this, GAME_WIDTH / 2, 184, [
      { label: 'SIM', onSelect: () => this.time.delayedCall(0, () => this._applyImportedSave(save)) },
      { label: 'NÃO', onSelect: () => this.time.delayedCall(0, () => this._cancelImport()) }
    ], { inputs: this.inputs, spacing: 20, startIndex: 1 });
    [...menu.texts, menu.cursor].forEach((text) => text.setDepth(102));
    this.importDialog = { objects: [dim, modalPanel, message], menu };
  }

  _closeImportDialog() {
    if (!this.importDialog) return;
    this.importDialog.menu.destroy();
    this.importDialog.objects.forEach((object) => object.destroy());
    this.importDialog = null;
  }

  _cancelImport() {
    this._closeImportDialog();
    this.scene.start(SCENES.MENU);
  }

  _applyImportedSave(save) {
    try {
      StorageManager.importSave(save);
      AudioManager.applySettings();
      this._closeImportDialog();
      this.scene.start(SCENES.MENU);
    } catch (error) {
      console.error('Falha ao importar save:', error);
      this._closeImportDialog();
      this.toast('FALHA AO IMPORTAR; SAVE MANTIDO');
    }
  }

  toast(msg) {
    this.toastT.setText(msg).setAlpha(1);
    this.tweens.add({ targets: this.toastT, alpha: 0, delay: 1200, duration: 400 });
  }

  _back() { this.scene.start(SCENES.MENU); }

  update(time, delta) {
    const dialogAtFrameStart = this.importDialog;
    this.inputs.update();
    if (dialogAtFrameStart) {
      dialogAtFrameStart.menu.update(delta / 1000);
      return;
    }
    const prevIndex = this.menu.index;
    this.menu.update(delta / 1000);
    if (this.menu.index !== prevIndex && this.confirmReset) { this.confirmReset = false; this.menu.refresh(); }
  }
}
