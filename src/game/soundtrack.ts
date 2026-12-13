import { useEffect, useRef } from 'react';
import type { GamePhase } from './types';
import type { Settings } from './settings';

const FILES = {
  command: '/audio/steel-horizon.mp3',
  battle: '/audio/overwatch.mp3',
};
type Track = keyof typeof FILES;
type Deck = {
  audio: HTMLAudioElement;
  gain: GainNode | null;
  volume: number;
  target: number;
  pending: boolean;
};

class Soundtrack {
  private decks = new Map<Track, Deck>();
  private context: AudioContext | null = null;
  private wanted: Track = 'command';
  private volume = 0;
  private frame = 0;
  private disposed = false;

  private deck(track: Track) {
    let deck = this.decks.get(track);
    if (deck) return deck;
    const audio = document.createElement('audio');
    audio.src = FILES[track];
    audio.preload = 'none';
    audio.loop = true;
    audio.hidden = true;
    audio.dataset.score = track;
    audio.volume = 0;
    document.body.append(audio);
    deck = { audio, gain: null, volume: 0, target: 0, pending: false };
    this.decks.set(track, deck);
    this.connect(deck);
    return deck;
  }
  private connect(deck: Deck) {
    if (!this.context || deck.gain) return;
    try {
      const source = this.context.createMediaElementSource(deck.audio);
      const gain = this.context.createGain();
      gain.gain.value = deck.volume;
      source.connect(gain);
      gain.connect(this.context.destination);
      deck.gain = gain;
      deck.audio.volume = 1;
    } catch {
      /* Native media volume remains a fallback. */
    }
  }
  private play(deck: Deck) {
    if (!deck.audio.paused || deck.pending) return;
    deck.pending = true;
    void deck.audio
      .play()
      .catch(() => {
        /* A user gesture will retry if autoplay was denied. */
      })
      .finally(() => {
        deck.pending = false;
        if (this.disposed || document.hidden) deck.audio.pause();
      });
  }
  unlock = () => {
    if (this.volume <= 0 || document.hidden) return;
    if (!this.context && typeof AudioContext === 'function') {
      try {
        this.context = new AudioContext();
        for (const deck of this.decks.values()) this.connect(deck);
      } catch {
        /* Native playback still works. */
      }
    }
    void this.context?.resume().catch(() => {});
    this.play(this.deck(this.wanted));
  };
  mix(track: Track, volume: number) {
    this.wanted = track;
    this.volume = volume;
    this.visibility();
  }
  visibility = () => {
    for (const deck of this.decks.values()) deck.target = 0;
    if (document.hidden) {
      for (const deck of this.decks.values()) {
        deck.audio.pause();
        deck.volume = 0;
        if (deck.gain) deck.gain.gain.value = 0;
        else deck.audio.volume = 0;
      }
      return;
    }
    if (!document.hidden && this.volume > 0) {
      const deck = this.deck(this.wanted);
      deck.target = this.volume;
      this.play(deck);
    }
    this.schedule();
  };
  private schedule() {
    if (!this.frame) this.frame = requestAnimationFrame(this.fade);
  }
  private fade = () => {
    this.frame = 0;
    let moving = false;
    for (const deck of this.decks.values()) {
      if (Math.abs(deck.target - deck.volume) > 0.0025) {
        deck.volume += (deck.target - deck.volume) * 0.087;
        moving = true;
      } else deck.volume = deck.target;
      if (deck.gain) deck.gain.gain.value = deck.volume;
      else deck.audio.volume = deck.volume;
      if (deck.volume === 0 && !deck.audio.paused) deck.audio.pause();
    }
    if (moving) this.schedule();
  };
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    for (const deck of this.decks.values()) {
      deck.audio.pause();
      deck.audio.removeAttribute('src');
      deck.audio.load();
      deck.audio.remove();
    }
    void this.context?.close().catch(() => {});
  }
}

export function useSoundtrack(
  settings: Settings,
  phase: GamePhase,
  calm: boolean
) {
  const score = useRef<Soundtrack | null>(null);
  useEffect(() => {
    const player = new Soundtrack();
    score.current = player;
    document.addEventListener('pointerdown', player.unlock, true);
    document.addEventListener('keydown', player.unlock, true);
    document.addEventListener('visibilitychange', player.visibility);
    return () => {
      document.removeEventListener('pointerdown', player.unlock, true);
      document.removeEventListener('keydown', player.unlock, true);
      document.removeEventListener('visibilitychange', player.visibility);
      player.dispose();
      score.current = null;
    };
  }, []);
  useEffect(() => {
    const battle = phase === 'playing' || phase === 'paused';
    const mix =
      phase === 'paused'
        ? 0.13
        : phase === 'playing'
          ? calm
            ? 0.38
            : 0.76
          : phase === 'title'
            ? 0.84
            : 0.55;
    score.current?.mix(
      battle ? 'battle' : 'command',
      settings.music && !settings.muted ? settings.musicVolume * mix : 0
    );
  }, [settings.music, settings.musicVolume, settings.muted, phase, calm]);
}
