//! The system keeps them, also those that wait for their time, while the app does not run. A press on one opens it.
use std::cell::Cell;
use std::io;
use std::path::Path;
use std::ptr::NonNull;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool};
use objc2_foundation::{NSArray, NSDictionary, NSError, NSSet, NSString, NSURL};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationAction,
    UNNotificationActionOptions, UNNotificationAttachment, UNNotificationCategory,
    UNNotificationCategoryOptions, UNNotificationDefaultActionIdentifier, UNNotificationRequest,
    UNNotificationResponse, UNNotificationSound, UNTimeIntervalNotificationTrigger,
    UNUserNotificationCenter as Center,
};
use tao::event_loop::EventLoopProxy;
use wry::RequestAsyncResponder;

use super::{Notice, Shown};
use crate::app::about::About;
use crate::host::answer::{failed, json};
use crate::names::{NoticeId, Place};
use crate::notices::notified::center;
use crate::window::News;

/// Before the id. What the web calls `Notification` has the name of a window there (`notified::Name`), and that is never this.
const OWN: &str = "~ ";
/// Under which the system keeps the page for a press anywhere on it. Those of the buttons are under their numbers.
const OPEN: &str = "open";

fn name_of(id: &NoticeId) -> Retained<NSString> {
    NSString::from_str(&format!("{OWN}{}", id.as_ref()))
}

/// The answer to `then`, once the system has taken it, or why it did not.
type Then = Cell<Option<RequestAsyncResponder>>;

/// The system asks the person first, once.
pub fn show(
    notice: &Notice,
    _: &About,
    folder: &Path,
    news: &EventLoopProxy<News>,
    then: RequestAsyncResponder,
) {
    let Some(center) = center(news) else {
        return then.respond(json(&Shown::Refused));
    };
    let given = Cell::new(Some((notice.clone(), then)));
    let folder = folder.to_owned();
    let asked = center.clone();
    let block = RcBlock::new(move |granted: Bool, _: *mut NSError| {
        let Some((notice, then)) = given.take() else {
            return;
        };
        if granted.as_bool() {
            show_allowed(&asked, &notice, &folder, Cell::new(Some(then)));
        } else {
            then.respond(json(&Shown::Refused));
        }
    });
    center.requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
        &block,
    );
}

fn show_allowed(center: &Retained<Center>, notice: &Notice, folder: &Path, then: Then) {
    let content = content_of(notice, folder);
    // The system wants more than nothing
    let trigger = notice.waits().map(|wait| {
        UNTimeIntervalNotificationTrigger::triggerWithTimeInterval_repeats(
            wait.as_secs_f64().max(0.1),
            false,
        )
    });
    // The one before may wait still, or be there already
    let name = name_of(&notice.id);
    let category = category_of(notice);
    if let Some(category) = &category {
        content.setCategoryIdentifier(&category.identifier());
    }
    let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
        &name,
        &content,
        trigger.as_deref().map(AsRef::as_ref),
    );
    let Some(category) = category else {
        return add(center, &request, then);
    };
    // The system takes all of them at once, and those of notifications that are still there have to stay
    let own = center.clone();
    let then = Cell::new(Some(then));
    let block = RcBlock::new(move |before: NonNull<NSSet<UNNotificationCategory>>| {
        // SAFETY: the system gives it for as long as this runs.
        let before = unsafe { before.as_ref() };
        own.setNotificationCategories(&before.setByAddingObject(&category));
        if let Some(then) = then.take() {
            add(&own, &request, then);
        }
    });
    center.getNotificationCategoriesWithCompletionHandler(&block);
}

fn add(center: &Center, request: &UNNotificationRequest, then: Then) {
    let block = RcBlock::new(move |error: *mut NSError| {
        if let Some(then) = then.take() {
            // SAFETY: the system gives one, or nothing, for as long as this runs.
            then.respond(match unsafe { error.as_ref() } {
                None => json(&Shown::On),
                Some(error) => {
                    let why = error.localizedDescription().to_string();
                    failed(&io::Error::other(why))
                }
            });
        }
    });
    center.addNotificationRequest_withCompletionHandler(request, Some(&block));
}

fn content_of(notice: &Notice, folder: &Path) -> Retained<UNMutableNotificationContent> {
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(notice.title.as_ref()));
    content.setBody(&NSString::from_str(notice.body.as_ref()));
    if !notice.silent {
        content.setSound(Some(&UNNotificationSound::defaultSound()));
    }
    // It shows one picture, and that of the app is always there
    let picture = notice.image.or(notice.icon);
    if let Some(attached) = picture.and_then(|picture| attached(&picture.path(folder))) {
        content.setAttachments(&NSArray::from_retained_slice(&[attached]));
    }
    let buttons = notice.buttons.iter().enumerate();
    let buttons = buttons.map(|(at, button)| (at.to_string(), &button.open));
    let open = notice.open.iter().map(|open| (OPEN.to_owned(), open));
    let (names, pages): (Vec<_>, Vec<_>) = open
        .chain(buttons)
        .map(|(name, page)| (NSString::from_str(&name), NSString::from_str(page.as_ref())))
        .unzip();
    let names: Vec<&NSString> = names.iter().map(|name| &**name).collect();
    let ways = NSDictionary::from_retained_objects(&names, &pages);
    // SAFETY: names and values are texts, which the system can keep.
    unsafe { content.setUserInfo(ways.cast_unchecked::<AnyObject, AnyObject>()) };
    content
}

/// The system takes the file for itself.
fn attached(path: &Path) -> Option<Retained<UNNotificationAttachment>> {
    let path = NSString::from_str(path.to_str()?);
    let place = NSURL::fileURLWithPath(&path);
    // SAFETY: there are no options that could be of a wrong kind.
    unsafe {
        UNNotificationAttachment::attachmentWithIdentifier_URL_options_error(
            &NSString::new(),
            &place,
            None,
        )
    }
    .ok()
}

/// The buttons. The same ones are of one category, so that there are not more and more of them.
fn category_of(notice: &Notice) -> Option<Retained<UNNotificationCategory>> {
    if notice.buttons.is_empty() {
        return None;
    }
    let actions = notice.buttons.iter().enumerate().map(|(at, button)| {
        UNNotificationAction::actionWithIdentifier_title_options(
            &NSString::from_str(&at.to_string()),
            &NSString::from_str(button.title.as_ref()),
            UNNotificationActionOptions::Foreground,
        )
    });
    let actions: Vec<_> = actions.collect();
    let titles: Vec<&str> = notice
        .buttons
        .iter()
        .map(|one| one.title.as_ref())
        .collect();
    Some(
        UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(
            &NSString::from_str(&titles.join("\n")),
            &NSArray::from_retained_slice(&actions),
            &NSArray::new(),
            UNNotificationCategoryOptions::empty(),
        ),
    )
}

/// What a press on it means, if it is one of these.
pub fn pressed(id: &str, response: &UNNotificationResponse) -> Option<News> {
    id.strip_prefix(OWN)?;
    let action = response.actionIdentifier();
    // SAFETY: the system has it for as long as the app runs.
    let is_whole = *action == *unsafe { UNNotificationDefaultActionIdentifier };
    let name = if is_whole {
        NSString::from_str(OPEN)
    } else {
        action
    };
    let ways = response.notification().request().content().userInfo();
    let page = ways.objectForKey(&name);
    let page = page.and_then(|page| page.downcast::<NSString>().ok());
    Some(News::Pressed(
        page.and_then(|page| Place::try_from(page.to_string()).ok()),
    ))
}

/// It is not to be shown any more, whether it is there or waits for its time.
pub fn take_back(id: &NoticeId, _: &About, news: &EventLoopProxy<News>) {
    if let Some(center) = center(news) {
        let ids = NSArray::from_retained_slice(&[name_of(id)]);
        center.removePendingNotificationRequestsWithIdentifiers(&ids);
        center.removeDeliveredNotificationsWithIdentifiers(&ids);
    }
}
