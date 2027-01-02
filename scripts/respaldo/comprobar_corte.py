"""Vuelve a leer desde los discos el corte indicado en el estado del mini."""
from ensayo import check
import json
from pathlib import Path
import sys

if __name__=='__main__':
    state=json.loads(Path(sys.argv[1]).read_text())
    keys=Path(sys.argv[2])
    for i,(slug,row) in enumerate(state['proyectos'].items()):
        check('NAS1' if i%2 else 'NAS2',slug,'base-'+row['base']['corte'],keys/(slug+'-tablas.gpg'))
