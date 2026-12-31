#pragma once
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
// One serial caller. Cancellation is safe on the UI thread.
void eve_reset(void);
void eve_cancel(void);
int32_t eve_plan(const char *path, const char *prompt, char *output, int32_t capacity);
#ifdef __cplusplus
}
#endif
