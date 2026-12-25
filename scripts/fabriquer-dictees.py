"""Fabrique les dictées d'essai de `app/tests/donnees/dictees/`.

    pip install piper-tts && python scripts/fabriquer-dictees.py DOSSIER_DES_VOIX

Le dossier contient `fr_FR-siwis-medium.onnx` et `fr_FR-upmc-medium.onnx` (et leurs .json),
téléchargés depuis https://huggingface.co/rhasspy/piper-voices. `ffmpeg` est requis.
"""
import json, pathlib, random, subprocess, sys
import numpy as np
from piper import PiperVoice, SynthesisConfig

ICI = pathlib.Path(__file__).resolve().parent.parent / 'app/tests/donnees/dictees'
VOIX = pathlib.Path(sys.argv[1])
FREQUENCE = 22050
MODELES = {n: PiperVoice.load(str(VOIX / f'fr_FR-{n}-medium.onnx')) for n in ('siwis', 'upmc')}
LOCUTEUR = {'siwis': None, 'upmc': SynthesisConfig(speaker_id=1)}
random.seed(12)


def silence(duree):
    return np.zeros(int(FREQUENCE * duree), np.int16)


def dire(voix, phrase):
    """La phrase, avec une hésitation de 0,6 à 1,1 s à chaque « … »."""
    sons = []
    for i, bout in enumerate(phrase.split('…')):
        if i:
            sons.append(silence(random.uniform(0.6, 1.1)))
        for bloc in MODELES[voix].synthesize(bout.strip(), syn_config=LOCUTEUR[voix]):
            sons.append(np.frombuffer(bloc.audio_int16_bytes, np.int16))
    return sons


for note in json.loads((ICI / 'dictees.json').read_text()):
    repliques = note.get('repliques') or [(note['voix'], p) for p in note['phrases']]
    sons = [silence(0.35)]
    for i, (voix, phrase) in enumerate(repliques):
        if i:
            sons.append(silence(random.uniform(0.6, 1.0)))
        sons += dire(voix, phrase)
    sons.append(silence(0.5))
    son = np.concatenate(sons).astype(np.float64)
    if 'bruit' in note:  # rapport signal sur bruit, en décibels
        bruit = np.random.default_rng(5).normal(size=len(son))
        son = son + bruit * np.sqrt((son ** 2).mean() / 10 ** (note['bruit'] / 10))
        son *= 0.8 * 32767 / np.abs(son).max()
    sortie = ICI / f"{note['cle']}.ogg"
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(FREQUENCE), '-ac', '1', '-i', '-',
                    '-c:a', 'libopus', '-b:a', '32k', str(sortie)], input=son.astype(np.int16).tobytes(), check=True)
    print(sortie.name, f'{sum(map(len, sons)) / FREQUENCE:.1f} s', sortie.stat().st_size, 'octets')
