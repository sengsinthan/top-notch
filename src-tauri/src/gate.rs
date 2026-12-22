//! Lets a watcher's thread sleep while the setting it serves is off.

use std::sync::{Condvar, Mutex, MutexGuard};

/// Closed (the watcher sleeps) until the UI opens it. While open, it holds what
/// the UI was last told, so a watcher that starts again neither misses a change
/// nor reports something the UI already knows.
pub struct Gate<T> {
    told: Mutex<Option<T>>,
    opened: Condvar,
}

impl<T> Default for Gate<T> {
    fn default() -> Self {
        Self { told: Mutex::new(None), opened: Condvar::new() }
    }
}

impl<T> Gate<T> {
    pub fn open(&self, told: T) {
        *self.lock() = Some(told);
        self.opened.notify_all();
    }

    pub fn close(&self) {
        *self.lock() = None;
    }

    /// Sleeps while the gate is closed. Returns whether it was.
    pub fn wait(&self) -> bool {
        let mut told = self.lock();
        let closed = told.is_none();
        while told.is_none() {
            told = self.opened.wait(told).unwrap_or_else(|e| e.into_inner());
        }
        closed
    }

    fn lock(&self) -> MutexGuard<'_, Option<T>> {
        self.told.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl<T: Clone + PartialEq> Gate<T> {
    /// Whether the UI should be told `now`: it's news, and the gate is open.
    pub fn is_news(&self, now: &T) -> bool {
        let mut told = self.lock();
        let news = told.as_ref().is_some_and(|t| t != now);
        if news {
            *told = Some(now.clone());
        }
        news
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{mpsc, Arc};
    use std::time::Duration;

    #[test]
    fn reports_only_news_and_only_while_open() {
        let gate = Gate::default();
        assert!(!gate.is_news(&1), "closed");
        gate.open(1);
        assert!(!gate.is_news(&1), "the UI knows");
        assert!(gate.is_news(&2));
        assert!(!gate.is_news(&2), "told just now");
        gate.close();
        assert!(!gate.is_news(&3), "closed");
        // Opened again with what the UI has read meanwhile.
        gate.open(3);
        assert!(!gate.is_news(&3));
        assert!(gate.is_news(&2));
    }

    #[test]
    fn a_watcher_sleeps_until_the_gate_opens() {
        let gate = Arc::new(Gate::default());
        let (tx, rx) = mpsc::channel();
        let watcher = gate.clone();
        std::thread::spawn(move || {
            watcher.wait();
            tx.send(())
        });
        assert!(rx.recv_timeout(Duration::from_millis(50)).is_err(), "still closed");
        gate.open(());
        assert_eq!(rx.recv_timeout(Duration::from_secs(30)), Ok(()), "woken");
        assert!(!gate.wait(), "nothing to wait for while it's open");
    }
}
