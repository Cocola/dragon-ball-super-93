  function menuSound(name) {
    if (muted || !['move', 'confirm'].includes(name)) return;
    unlockAudio();
    if (!audio || audio.state !== 'running') return;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const now = audio.currentTime;
    const confirm = name === 'confirm';
    const end = now + (confirm ? .095 : .045);
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(confirm ? 440 : 330, now);
    tone.frequency.exponentialRampToValueAtTime(confirm ? 660 : 350, end);
    volume.gain.setValueAtTime(.0001, now);
    volume.gain.exponentialRampToValueAtTime(.07, now + .006);
    volume.gain.exponentialRampToValueAtTime(.0001, end);
    tone.connect(volume); volume.connect(gain);
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
    tone.start(now); tone.stop(end);
  }
