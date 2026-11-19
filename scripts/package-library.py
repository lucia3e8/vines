"""Build the npm tarball and the flat browser ZIP from the npm file allowlist."""
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

site = Path(__file__).resolve().parents[1] / "dist"
releases = site / "releases"
releases.mkdir(exist_ok=True)

with tempfile.TemporaryDirectory(dir=releases) as directory:
    staging = Path(directory)
    packed = subprocess.run(
        ["npm", "pack", "--json", "--ignore-scripts", "--pack-destination", str(staging)],
        cwd=site, capture_output=True, text=True, check=True,
    )
    filename = json.loads(packed.stdout)[0]["filename"]
    tar_path = staging / filename
    zip_path = staging / "underleaf-renderer.zip"
    with tarfile.open(tar_path, "r:gz") as source, ZipFile(zip_path, "w") as target:
        for member in source.getmembers():
            if member.isfile():
                entry = ZipInfo(member.name.removeprefix("package/"))
                entry.external_attr = 0o100644 << 16
                target.writestr(entry, source.extractfile(member).read(), ZIP_DEFLATED)
    tar_path.replace(releases / filename)
    zip_path.replace(site / zip_path.name)
    print(filename)
