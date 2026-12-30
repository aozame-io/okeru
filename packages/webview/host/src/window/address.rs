//! Where the web views find the page, and what runs in it before all else.

/// Where every web view finds the page.
pub const ADDRESS: &str = "app://localhost/";
/// How the web view of Windows writes that. Elsewhere this would be the address of a server on this computer, whoever that belongs to.
pub const WRITTEN: &str = if cfg!(windows) {
    "http://app.localhost/"
} else {
    ADDRESS
};
/// Windows runs what is added in every frame of the page, also in those of other sites. They must not come to know the word in it.
pub(super) fn of_page_itself(script: &str) -> String {
    format!(
        "if (window === window.top && location.href.startsWith('{WRITTEN}')) {{ (() => {{ {script}\n}})(); }}"
    )
}
/// For the frames in the page. There is nothing secret in it. Those of the app itself show their dialogs by way of the page: the web views of
/// Linux and of a Mac show them as little as those of another site. And a link of another site that leads the whole window away goes to the
/// browser anyway, but the web view of Linux would first give up what the page is loading. `closed`: the app says where it connects to. Then
/// no frame that is not of another site has what no policy holds back (`src/page/connect.ts`), whatever the page has made of its own.
pub(super) fn in_frames(closed: bool) -> String {
    format!(
        r"if (window !== window.top) {{
  if ({closed} && (location.href.startsWith('{WRITTEN}') || !/^https?:$/.test(location.protocol))) {{
    delete window.RTCPeerConnection;
    delete window.webkitRTCPeerConnection;
  }}
  try {{
    const {{ alert, confirm, prompt }} = window.top;
    Object.assign(window, {{ alert, confirm, prompt }});
  }} catch {{
    addEventListener('click', (event) => {{
      const link = event.composedPath().find((one) => one instanceof HTMLAnchorElement);
      if (link && (link.target === '_top' || (link.target === '_parent' && window.parent === window.top))) link.target = '_blank';
    }}, true);
  }}
}}"
    )
}
/// Whether it is a page of the app.
pub fn is_own(address: &str) -> bool {
    address.starts_with(WRITTEN) || address.starts_with(ADDRESS)
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_server_of_this_computer_is_not_the_page() {
        assert!(is_own("app://localhost/a") && is_own(WRITTEN));
        assert_eq!(is_own("http://app.localhost/a"), cfg!(windows));
        for other in [
            "http://app.localhost:8080/",
            "http://app.localhost.example.com/",
            "https://app.localhost/",
            "http://localhost/",
            "app://other/",
            "about:blank",
        ] {
            assert!(!is_own(other), "{other}");
        }
    }
}
