//! Notifications on a Mac. Its web view has none, while the others only have to be allowed to show them.
use std::cell::Cell;
use std::ptr::NonNull;
#[cfg(not(target_os = "macos"))]
use std::sync::PoisonError;
use std::sync::{Mutex, OnceLock};

use block2::{DynBlock, RcBlock};
use objc2::rc::Retained;
use objc2::runtime::{Bool, ProtocolObject};
use objc2::{AnyThread as _, DefinedClass as _, define_class, msg_send};
use objc2_foundation::{NSArray, NSBundle, NSError, NSObject, NSObjectProtocol, NSString};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent, UNNotification,
    UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
    UNNotificationSettings, UNNotificationSound, UNUserNotificationCenter as Center,
    UNUserNotificationCenterDelegate,
};
use serde::Deserialize;
use tao::event_loop::EventLoopProxy;
use wry::RequestAsyncResponder;

use crate::app::locked::locked;
use crate::host::answer::json;
use crate::names::{NoticeId, NoticeText, WindowName};
use crate::notices;
use crate::window::News;

#[derive(Deserialize)]
pub struct Notice {
    pub id: NoticeId,
    pub title: NoticeText,
    pub body: NoticeText,
    pub silent: bool,
}

/// What the system calls a notification: the name of the window, and what the page knows it by.
pub struct Name {
    pub of: WindowName,
    pub id: NoticeId,
}

impl Name {
    pub fn new(of: WindowName, id: NoticeId) -> Self {
        Self { of, id }
    }

    fn read(name: &str) -> Option<Self> {
        let (of, id) = name.split_once(' ')?;
        Some(Self::new(
            WindowName::given(of),
            id.to_owned().try_into().ok()?,
        ))
    }

    fn written(&self) -> Retained<NSString> {
        NSString::from_str(&format!("{} {}", self.of, self.id.as_ref()))
    }
}

define_class!(
    // SAFETY: `NSObject` asks nothing of what is made of it, and there is no `Drop`.
    #[unsafe(super(NSObject))]
    #[ivars = Mutex<EventLoopProxy<News>>]
    struct Listener;

    unsafe impl NSObjectProtocol for Listener {}

    unsafe impl UNUserNotificationCenterDelegate for Listener {
        // Without this a Mac shows none while the app is in front
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_show(
            &self,
            _: &Center,
            _: &UNNotification,
            then: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
        ) {
            then.call((UNNotificationPresentationOptions::Banner
                | UNNotificationPresentationOptions::List
                | UNNotificationPresentationOptions::Sound,));
        }
        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn was_clicked(
            &self,
            _: &Center,
            response: &UNNotificationResponse,
            then: &DynBlock<dyn Fn()>,
        ) {
            let id = response.notification().request().identifier().to_string();
            let pressed = notices::pressed(&id, response);
            let told = pressed.or_else(|| Name::read(&id).map(News::Notified));
            if let Some(told) = told {
                let news = locked(self.ivars());
                let _ = news.send_event(told);
            }
            then.call(());
        }
    }
);

/// The center keeps no hold of whoever listens.
struct Kept(Retained<Listener>);
// SAFETY: all that it has is behind a lock, and nobody changes the object itself.
unsafe impl Send for Kept {}
// SAFETY: as above.
unsafe impl Sync for Kept {}
static LISTENER: OnceLock<Kept> = OnceLock::new();

/// Nothing for a program that is no app: the system would end it.
pub fn center(news: &EventLoopProxy<News>) -> Option<Retained<Center>> {
    NSBundle::mainBundle().bundleIdentifier()?;
    let center = Center::currentNotificationCenter();
    // It needs what the window has.
    // ast-grep-ignore: lazy-static
    let listener = LISTENER.get_or_init(|| {
        let listener = Listener::alloc().set_ivars(Mutex::new(news.clone()));
        // SAFETY: `init` of `NSObject` takes nothing and gives the object.
        Kept(unsafe { msg_send![super(listener), init] })
    });
    center.setDelegate(Some(ProtocolObject::from_ref(&*listener.0)));
    Some(center)
}

/// What the web calls the answer of the person: `granted`, `denied`, or `default` before there is one.
pub fn state(news: &EventLoopProxy<News>, then: RequestAsyncResponder) {
    let then = Cell::new(Some(then));
    let tell = move |state: &str| {
        if let Some(then) = then.take() {
            then.respond(json(&state));
        }
    };
    let Some(center) = center(news) else {
        return tell("denied");
    };
    let block = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
        // SAFETY: the system gives it for as long as this runs.
        let status = unsafe { settings.as_ref() }.authorizationStatus();
        tell(match status {
            UNAuthorizationStatus::NotDetermined => "default",
            UNAuthorizationStatus::Denied => "denied",
            _ => "granted",
        });
    });
    center.getNotificationSettingsWithCompletionHandler(&block);
}

/// The system asks the person, once.
pub fn ask(news: &EventLoopProxy<News>, then: RequestAsyncResponder) {
    let Some(center) = center(news) else {
        return then.respond(json(&"denied"));
    };
    let then = Cell::new(Some(then));
    let block = RcBlock::new(move |granted: Bool, _: *mut NSError| {
        if let Some(then) = then.take() {
            let said = if granted.as_bool() {
                "granted"
            } else {
                "denied"
            };
            then.respond(json(&said));
        }
    });
    center.requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
        &block,
    );
}

/// `name`: also says which window it is of. One with the same id takes the place of the one before. The answer is whether it is shown.
pub fn show(
    news: &EventLoopProxy<News>,
    name: &Name,
    notice: &Notice,
    then: RequestAsyncResponder,
) {
    let Some(center) = center(news) else {
        return then.respond(json(&false));
    };
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(notice.title.as_ref()));
    content.setBody(&NSString::from_str(notice.body.as_ref()));
    if !notice.silent {
        content.setSound(Some(&UNNotificationSound::defaultSound()));
    }
    let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
        &name.written(),
        &content,
        None,
    );
    let then = Cell::new(Some(then));
    let block = RcBlock::new(move |error: *mut NSError| {
        if let Some(then) = then.take() {
            then.respond(json(&error.is_null()));
        }
    });
    center.addNotificationRequest_withCompletionHandler(&request, Some(&block));
}

pub fn take_back(news: &EventLoopProxy<News>, name: &Name) {
    if let Some(center) = center(news) {
        let ids = NSArray::from_retained_slice(&[name.written()]);
        center.removeDeliveredNotificationsWithIdentifiers(&ids);
    }
}
