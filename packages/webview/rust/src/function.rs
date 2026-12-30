//! The functions that the macros have found, and how each is called.
#![allow(
    clippy::missing_errors_doc,
    reason = "only the macros write calls of these"
)]
use std::any::TypeId;
use std::collections::{BTreeMap, HashSet};
use std::vec::IntoIter;

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::value::RawValue;
use ts_rs::{Config, TS, TypeVisitor};

use crate::pack::{self, Arrived, Parcel};
use crate::page::Page;
use crate::{Error, Result};

/// A function of the helper that the page calls.
#[derive(Debug)]
pub struct Function {
    /// As the page calls it.
    pub name: &'static str,
    /// What the maker has written above it.
    pub docs: &'static str,
    /// Takes what the page has sent, and calls it.
    pub run: fn(&mut Arguments) -> Result<Parcel>,
    /// For TypeScript.
    pub shape: fn(&mut Types) -> Shape,
    /// How it is written, for the Rust of the page (`src/fits.ts`).
    pub rust: &'static str,
}

/// A function that the page has.
#[derive(Debug)]
pub struct Asked {
    /// As the page has it.
    pub name: &'static str,
    /// What the maker has written above it.
    pub docs: &'static str,
    /// For TypeScript.
    pub shape: fn(&mut Types) -> Shape,
    /// As in [`Function`].
    pub rust: &'static str,
}

/// A type of the maker.
#[derive(Debug)]
pub struct Value {
    /// As in [`Function`].
    pub rust: &'static str,
}

inventory::collect!(Function);
inventory::collect!(Asked);
inventory::collect!(Value);

/// What the page gives, one after the other.
#[derive(Debug)]
pub struct Arguments {
    values: IntoIter<Box<RawValue>>,
    page: Page,
}

impl Arguments {
    pub fn take<T: Argument>(&mut self, name: &str) -> Result<T> {
        T::take(self).map_err(|error| format!("`{name}` does not fit: {error}").into())
    }

    pub fn end(&self) -> Result<()> {
        match self.values.len() {
            0 => {
                // What no value has a place for is not kept until the function is done
                pack::forget();
                Ok(())
            }
            _ => Err("this function takes fewer values".into()),
        }
    }
}

pub trait Argument: Sized {
    fn take(arguments: &mut Arguments) -> Result<Self>;
    /// Nothing for what the page does not give.
    fn name(types: &mut Types) -> Option<String>;
}

impl<T: DeserializeOwned + TS + 'static> Argument for T {
    fn take(arguments: &mut Arguments) -> Result<Self> {
        // What the page leaves out is `null`, which an `Option` can be
        let value = arguments.values.next();
        let value = value.as_deref().map_or("null", RawValue::get);
        serde_json::from_str(value).map_err(|error| {
            let text = error.to_string();
            // Where it stands in what is sent says nothing to anybody
            let place = format!(" at line {} column {}", error.line(), error.column());
            text.strip_suffix(&place).unwrap_or(&text).into()
        })
    }

    fn name(types: &mut Types) -> Option<String> {
        Some(types.name::<T>())
    }
}

impl Argument for Page {
    fn take(arguments: &mut Arguments) -> Result<Self> {
        Ok(arguments.page.clone())
    }

    fn name(_: &mut Types) -> Option<String> {
        None
    }
}

/// What a function gives that cannot fail.
pub fn sure(value: impl Serialize, arguments: &Arguments) -> Result<Parcel> {
    arguments.page.parcel(&value)
}

/// What a function gives that may fail.
pub fn perhaps<E: Into<Error>>(
    value: Result<impl Serialize, E>,
    arguments: &Arguments,
) -> Result<Parcel> {
    sure(value.map_err(Into::into)?, arguments)
}

/// So that the macros can name what is in a `Result`, however the maker has written that.
pub trait Fallible {
    /// What is there when it went well.
    type Value;
}

impl<T, E> Fallible for Result<T, E> {
    type Value = T;
}

pub fn call(name: &str, arrived: Arrived, page: Page) -> Result<Parcel> {
    let function = inventory::iter::<Function>
        .into_iter()
        .find(|one| one.name == name)
        .ok_or_else(|| format!("the helper has no function {name}"))?;
    arrived.with(|json| {
        let values: Vec<Box<RawValue>> = serde_json::from_slice(json)?;
        (function.run)(&mut Arguments {
            values: values.into_iter(),
            page,
        })
    })
}

// ---- For TypeScript

/// What a function takes and gives, in TypeScript.
#[derive(Debug)]
pub struct Shape {
    /// Names and types.
    pub takes: Vec<(&'static str, String)>,
    /// A type.
    pub gives: String,
}

/// Without what the page does not give.
#[must_use]
pub fn takes<const COUNT: usize>(
    all: [(&'static str, Option<String>); COUNT],
) -> Vec<(&'static str, String)> {
    all.into_iter()
        .filter_map(|(name, kind)| Some((name, kind?)))
        .collect()
}

#[derive(Debug, Default)]
pub struct Types {
    seen: HashSet<TypeId>,
    /// How each is declared, by its name.
    pub all: BTreeMap<String, String>,
    pub wrong: Vec<String>,
}

fn config() -> Config {
    // JSON has only such numbers
    Config::new().with_large_int("number")
}

impl Types {
    pub fn name<T: TS + 'static>(&mut self) -> String {
        self.visit::<T>();
        T::name(&config())
    }

    pub fn argument<T: Argument>(&mut self) -> Option<String> {
        T::name(self)
    }
}

impl TypeVisitor for Types {
    fn visit<T: TS + 'static + ?Sized>(&mut self) {
        if !self.seen.insert(TypeId::of::<T>()) {
            return;
        }
        T::visit_generics(self);
        T::visit_dependencies(self);
        // Only what the maker has written has a declaration
        if T::output_path().is_none() {
            return;
        }
        let (name, text) = (T::ident(&config()), T::decl(&config()));
        let text = format!("{}export {text}", T::docs().unwrap_or_default());
        let before = self.all.insert(name.clone(), text.clone());
        if before.is_some_and(|before| before != text) {
            self.wrong.push(format!("there are two different types {name}. Give one another name, for TypeScript has them side by side"));
        }
    }
}

#[derive(Serialize)]
struct Told {
    name: &'static str,
    docs: &'static str,
    takes: Vec<(&'static str, String)>,
    gives: String,
}

/// Everything that TypeScript is to know, as `src/helperTypes.ts` reads it.
#[derive(Serialize)]
pub struct Everything {
    functions: Vec<Told>,
    asked: Vec<Told>,
    types: Vec<String>,
    wrong: Vec<String>,
    /// A line of JSON of each function and type, as the Rust of the page has them, too.
    rust: Vec<&'static str>,
}

impl Everything {
    pub fn new() -> Self {
        let mut types = Types::default();
        let mut told = |name, docs, shape: fn(&mut Types) -> Shape| {
            let Shape { takes, gives } = shape(&mut types);
            Told {
                name,
                docs,
                takes,
                gives,
            }
        };
        let mut functions: Vec<_> = inventory::iter::<Function>
            .into_iter()
            .map(|one| told(one.name, one.docs, one.shape))
            .collect();
        let mut asked: Vec<_> = inventory::iter::<Asked>
            .into_iter()
            .map(|one| told(one.name, one.docs, one.shape))
            .collect();
        // The linker lays them in any order
        functions.sort_by_key(|one| one.name);
        asked.sort_by_key(|one| one.name);
        for all in [&functions, &asked] {
            for pair in all.windows(2) {
                if let [one, other] = pair
                    && one.name == other.name
                {
                    types
                        .wrong
                        .push(format!("there are two functions {}", one.name));
                }
            }
        }
        let mut rust: Vec<_> = (inventory::iter::<Function>.into_iter().map(|one| one.rust))
            .chain(inventory::iter::<Asked>.into_iter().map(|one| one.rust))
            .chain(inventory::iter::<Value>.into_iter().map(|one| one.rust))
            .collect();
        rust.sort_unstable();
        Self {
            functions,
            asked,
            types: types.all.into_values().collect(),
            wrong: types.wrong,
            rust,
        }
    }
}
