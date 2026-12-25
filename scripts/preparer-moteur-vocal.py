"""Assemble le moteur vocal de `app/public/moteur/` et son modèle de `app/public/modeles/`.

    python scripts/preparer-moteur-vocal.py DOSSIER_SHERPA DOSSIER_MODELE

- DOSSIER_SHERPA : l'archive `sherpa-onnx-wasm-simd-v1.12.20-en-asr-zipformer.tar.bz2` des
  publications de k2-fsa/sherpa-onnx (Apache 2.0), dépliée. Seul son moteur sert ; le modèle
  anglais qu'elle contient est remplacé.
- DOSSIER_MODELE : `encoder.onnx`, `decoder.onnx`, `joiner.onnx`, `tokens.txt` de
  huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-fr-kroko-2025-08-06
  (Kroko, Banafo, CC BY-SA).
"""
import json, pathlib, re, shutil, sys

sherpa, modele = map(pathlib.Path, sys.argv[1:3])
public = pathlib.Path(__file__).resolve().parent.parent / 'app/public'
moteur = public / 'moteur/v1'
moteur.mkdir(parents=True, exist_ok=True)

# Le moteur lit ses fichiers dans un seul paquet, dont le contenu est décrit en dur.
liste, position = [], 0
with open(public / 'modeles/kroko-fr-2025-08.data', 'wb') as paquet:
    for nom in ('decoder.onnx', 'encoder.onnx', 'joiner.onnx', 'tokens.txt'):
        octets = (modele / nom).read_bytes()
        paquet.write(octets)
        liste.append({'filename': f'/{nom}', 'start': position, 'end': position + len(octets)})
        position += len(octets)

source = (sherpa / 'sherpa-onnx-wasm-main-asr.js').read_text()
source, n = re.subn(r'loadPackage\(\{"files":\[.*?\],"remote_package_size":\d+\}\)',
                    lambda _: 'loadPackage(' + json.dumps({'files': liste, 'remote_package_size': position}) + ')', source)
assert n == 1, 'le chargeur du moteur a changé de forme'
(moteur / 'sherpa.js').write_text(source)
shutil.copy(sherpa / 'sherpa-onnx-wasm-main-asr.wasm', moteur / 'sherpa-onnx-wasm-main-asr.wasm')
shutil.copy(sherpa / 'sherpa-onnx-asr.js', moteur / 'sherpa-api.js')
print(position, 'octets de modèle')
