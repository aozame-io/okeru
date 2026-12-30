use std::cell::Cell;
#[cfg(unix)]
use std::os::unix::fs::symlink;
use std::{env, process};

use super::*;

fn folder(name: &str) -> PathBuf {
    let folder = env::temp_dir().join(format!("okeru-webview-{name}-{}", process::id()));
    fs::create_dir_all(&folder).unwrap();
    folder
}

#[test]
fn a_file_is_read_again_when_it_was_written_in_the_meantime() {
    // Emptied and then written, as most programs do it
    let sizes = Cell::new(0);
    let state = || {
        let size = [0, 2].get(sizes.get()).copied().unwrap_or(2);
        sizes.set(sizes.get() + 1);
        Ok(size)
    };
    let reads = Cell::new(0);
    let read = || {
        reads.set(reads.get() + 1);
        Ok(reads.get())
    };
    assert_eq!(settled(state, read).unwrap(), (2, 2));
    // One that never comes to rest is not waited for
    let always = Cell::new(0);
    let changing = || {
        always.set(always.get() + 1);
        Ok(always.get())
    };
    assert_eq!(settled(changing, || Ok("a")).unwrap(), ("a", 6));
}

#[test]
fn a_file_is_read_and_written_in_its_place() {
    let folder = folder("write");
    let path = folder.join("a.txt");
    fs::write(&path, "one").unwrap();
    let files = Files::default();
    let number = files.give(&path);
    assert_eq!(
        files.give(
            &folder
                .join("../")
                .join(folder.file_name().unwrap())
                .join("a.txt")
        ),
        number
    );
    assert_eq!(
        files.read(number, Range::default()).unwrap().0.bytes,
        b"one"
    );
    files.write(number, b"two").unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"two");
    assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    fs::remove_dir_all(folder).unwrap();
}

#[test]
fn what_somebody_else_wrote_is_not_lost() {
    let folder = folder("both");
    let path = folder.join("a.txt");
    fs::write(&path, "one").unwrap();
    let (here, there) = (Files::default(), Files::default());
    let (mine, theirs) = (here.give(&path), there.give(&path));
    here.read(mine, Range::default()).unwrap();
    there.read(theirs, Range::default()).unwrap();
    there.write(theirs, b"theirs").unwrap();
    there.write(theirs, b"theirs again").unwrap();
    let error = here.write(mine, b"mine").unwrap_err();
    assert_eq!(error.kind(), io::ErrorKind::ResourceBusy);
    assert_eq!(fs::read(&path).unwrap(), b"theirs again");
    here.overwrite(mine, b"mine").unwrap();
    here.write(mine, b"mine again").unwrap();
    assert!(there.write(theirs, b"theirs").is_err());
    // Whoever has read it knows what it writes over
    there.read(theirs, Range::default()).unwrap();
    there.write(theirs, b"theirs").unwrap();
    fs::remove_file(&path).unwrap();
    here.write(mine, b"new").unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"new");
    fs::remove_dir_all(folder).unwrap();
}

#[test]
fn what_was_not_given_is_not_touched() {
    let files = Files::default();
    let error = files.read(FileNumber(0), Range::default()).unwrap_err();
    assert_eq!(error.kind(), io::ErrorKind::PermissionDenied);
    assert!(files.write(FileNumber(3), b"").is_err());
}

fn named(name: &str) -> Inside {
    serde_json::from_value(serde_json::json!({ "name": name })).unwrap()
}

#[test]
fn a_folder_gives_only_what_lies_in_it() {
    let own = folder("within");
    fs::write(own.join("a.txt"), "a").unwrap();
    let files = Files::default();
    let number = files.give(&own);
    assert_eq!(
        files.within(number, &named("b")).unwrap_err().kind(),
        io::ErrorKind::NotFound
    );
    #[cfg(unix)]
    {
        symlink("/etc", own.join("out")).unwrap();
        assert_eq!(files.inside(number).unwrap().len(), 1);
        for denied in [
            files.within(number, &named("out")).map(drop),
            files.remove(number, &named("out")),
        ] {
            assert_eq!(denied.unwrap_err().kind(), io::ErrorKind::PermissionDenied);
        }
    }
    let sub = Inside {
        is_folder: true,
        create: true,
        ..named("sub")
    };
    let sub = files.give(&files.within(number, &sub).unwrap());
    let file = Inside {
        create: true,
        ..named("c.txt")
    };
    let file = files.give(&files.within(sub, &file).unwrap());
    assert_eq!(files.way(number, file).unwrap().unwrap(), ["sub", "c.txt"]);
    assert_eq!(files.way(sub, number).unwrap(), None);
    assert_eq!(
        files.within(number, &named("sub")).unwrap_err().kind(),
        io::ErrorKind::IsADirectory
    );
    assert_eq!(
        files.remove(number, &named("sub")).unwrap_err().kind(),
        io::ErrorKind::DirectoryNotEmpty
    );
    fs::remove_dir_all(own).unwrap();
}
