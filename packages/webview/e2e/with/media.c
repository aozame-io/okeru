/* Of PipeWire 1.0, which Ubuntu 24.04 has: what shows a picture may still read it when the memory of the camera of the test is gone, and
 * the web view ends (seen in more than half of the runs). For the test (LD_PRELOAD) each picture is copied before. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <string.h>

void *gst_element_factory_make(const char *kind, const char *name) {
  void *(*make)(const char *, const char *) = dlsym(RTLD_NEXT, "gst_element_factory_make");
  void (*set)(void *, const char *, ...) = dlsym(RTLD_DEFAULT, "g_object_set");
  void *made = make(kind, name);
  if (made != NULL && strcmp(kind, "pipewiresrc") == 0) set(made, "always-copy", 1, NULL);
  return made;
}
