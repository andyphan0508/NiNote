use crate::Workspace;

pub(crate) fn temp_ws() -> (tempfile::TempDir, Workspace) {
    let dir = tempfile::TempDir::new().unwrap();
    let ws = Workspace::create(dir.path()).unwrap();
    (dir, ws)
}

pub(crate) fn hostile_fixture() -> &'static [u8] {
    include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../fixtures/markdown/hostile.md"))
}
