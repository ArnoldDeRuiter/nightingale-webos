// Stand-in for the sound card library of the Android emulator (API 35, x86_64): the microphone hears mic.raw (mono,
// 16 bit, 44100 Hz) in real time, over and over. How to use it: AGENTS.md
__asm__(".section .rodata\n.globl mic\n.hidden mic\nmic:\n.incbin \"mic.raw\"\n.globl mic_end\n.hidden mic_end\nmic_end:\n.previous");
extern const short mic[] __attribute__((visibility("hidden"))), mic_end[] __attribute__((visibility("hidden")));
typedef long long i64; struct ts { long s, n; };
static long sys(long n, long a, long b, long c) { long r; __asm__ volatile("syscall" : "=a"(r) : "a"(n), "D"(a), "S"(b), "d"(c) : "rcx", "r11", "memory"); return r; }
static i64 now(void) { struct ts t; sys(228, 1, (long)&t, 0); return t.s * 1000000000LL + t.n; }
struct config { unsigned channels, rate, period_size, period_count; };
struct pcm { int in; unsigned channels, rate; i64 start, frames; };
static struct pcm all[16]; static int used;
struct pcm *pcm_open(unsigned card, unsigned device, unsigned flags, const struct config *c) {
  struct pcm *p = &all[used++ & 15]; p->in = !!(flags & 0x10000000); p->channels = c->channels; p->rate = c->rate; p->start = 0; p->frames = 0; return p; }
int pcm_close(struct pcm *p) { return 0; }
int pcm_is_ready(const struct pcm *p) { return 1; }
int pcm_prepare(struct pcm *p) { p->start = 0; p->frames = 0; return 0; }
const char *pcm_get_error(const struct pcm *p) { return "none"; }
static void wait(struct pcm *p, unsigned frames) {
  if (!p->start) p->start = now();
  p->frames += frames; i64 left = p->start + p->frames * 1000000000LL / p->rate - now();
  if (left > 0) { struct ts t = { left / 1000000000LL, left % 1000000000LL }; sys(35, (long)&t, 0, 0); } }
int pcm_writei(struct pcm *p, const void *d, unsigned n) { wait(p, n); return n; }
int pcm_readi(struct pcm *p, void *d, unsigned n) {
  wait(p, n); short *o = d; i64 size = mic_end - mic, at = (p->start / 1000) * 441 / 10000 + (p->frames - n) * 44100 / p->rate;
  for (unsigned i = 0; i < n; i++) { short v = mic[(at + (i64)i * 44100 / p->rate) % size]; for (unsigned c = 0; c < p->channels; c++) *o++ = v; }
  return n; }
static int one;
void *mixer_open(unsigned c) { return &one; }
void mixer_close(void *m) {}
void *mixer_get_ctl_by_name(void *m, const char *n) { return &one; }
unsigned mixer_ctl_get_num_values(const void *c) { return 1; }
int mixer_ctl_set_percent(void *c, unsigned i, int v) { return 0; }
int mixer_ctl_set_value(void *c, unsigned i, int v) { return 0; }
