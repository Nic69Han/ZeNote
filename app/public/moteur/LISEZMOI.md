# Moteur vocal embarqué

- `v1/sherpa*` : sherpa-onnx 1.12.20 compilé en WebAssembly (k2-fsa, Apache 2.0).
- `v1/ouvrier.js` : le Worker de ZeNote qui le pilote.
- `../modeles/kroko-fr-2025-08.data` : modèle français Kroko Community (Banafo, https://kroko.ai,
  CC BY-SA), converti par k2-fsa, non modifié.

Refait par `scripts/preparer-moteur-vocal.py`. Ces fichiers sont gardés en cache par le service
worker sans être revérifiés : en changer le contenu demande de changer le dossier `v1`, ou le nom
du modèle.
