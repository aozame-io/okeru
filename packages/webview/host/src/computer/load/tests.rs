use super::*;

#[test]
fn this_computer_has_a_load() {
    let load = read().unwrap();
    for part in [load.cpu, load.memory, load.disk] {
        assert!(part.used > 0 && part.used <= part.total, "{load:?}");
    }
    // Nothing that this is tried on has less than 1 GB, or as much as 64 TB
    for part in [load.memory, load.disk] {
        assert!((1 << 30..1 << 46).contains(&part.total), "{load:?}");
    }
    let later = read().unwrap().cpu;
    assert!(later.total >= load.cpu.total && later.used >= load.cpu.used);
}

#[test]
fn linux_is_read_as_it_is_written() {
    let part = cpu_in("cpu  10 20 30 400 50 6 7 8 9 10\ncpu0 1 2 3 4\n").unwrap();
    assert_eq!((part.used, part.total), (81, 531));
    assert!(cpu_in("intr 1").is_none());
    let part = memory_in("MemTotal: 1000 kB\nMemFree: 1 kB\nMemAvailable:  600 kB\n").unwrap();
    assert_eq!((part.used, part.total), (400 * 1024, 1000 * 1024));
}
