// 携帯のアプリと同じ順番で、llama.cpp の C の口を呼ぶ確かめ用。
// cc probe.c -I<llama.cpp>/include -I<llama.cpp>/ggml/include -L<部品> -lllama -lggml -lggml-base -o probe
// ./probe model.gguf prompt.txt grammar.gbnf
#include "llama.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static char * slurp(const char * p) { FILE * f = fopen(p, "rb"); if (!f) exit(9); fseek(f, 0, SEEK_END); long n = ftell(f); rewind(f); char * s = calloc(n + 1, 1); if (fread(s, 1, n, f) != (size_t) n) exit(9); fclose(f); return s; }
static void quiet(enum ggml_log_level l, const char * t, void * u) { (void) u; if (l >= GGML_LOG_LEVEL_ERROR) fputs(t, stderr); }
int main(int argc, char ** argv) {
    if (argc != 4) return 9;
    llama_log_set(quiet, NULL);
    ggml_backend_load_all();
    llama_backend_init();
    struct llama_model_params mp = llama_model_default_params();
    mp.n_gpu_layers = 0; mp.use_extra_bufts = false; mp.load_mode = LLAMA_LOAD_MODE_MMAP;
    struct llama_model * model = llama_model_load_from_file(argv[1], mp); if (!model) return 2;
    struct llama_context_params cp = llama_context_default_params();
    cp.n_ctx = 1024; cp.n_batch = 128; cp.n_ubatch = 128; cp.n_threads = 2; cp.n_threads_batch = 2; cp.offload_kqv = false; cp.op_offload = false; cp.no_perf = false;
    struct llama_context * ctx = llama_init_from_model(model, cp); if (!ctx) return 3;
    const struct llama_vocab * vocab = llama_model_get_vocab(model);
    char * prompt = slurp(argv[2]); char * grammar = slurp(argv[3]);
    int cap = (int) strlen(prompt) + 8; llama_token * tok = malloc(cap * sizeof *tok);
    int n = llama_tokenize(vocab, prompt, (int) strlen(prompt), tok, cap, false, true);
    if (n <= 0 || n > 800) return 4;
    struct llama_sampler * chain = llama_sampler_chain_init(llama_sampler_chain_default_params());
    struct llama_sampler * g = llama_sampler_init_grammar(vocab, grammar, "root"); if (!g) return 5;
    llama_sampler_chain_add(chain, g); llama_sampler_chain_add(chain, llama_sampler_init_greedy());
    struct llama_batch_ext * batch = llama_batch_ext_init(ctx);
    llama_memory_clear(llama_get_memory(ctx), true);
    int pos = 0;
    while (pos < n) {
        llama_batch_ext_clear(batch);
        for (int i = 0; i < 128 && pos < n; i++, pos++) { int at = llama_batch_ext_add_token(batch, 0, tok[pos]); llama_pos q = pos; llama_batch_ext_set_pos(batch, at, &q); llama_batch_ext_set_output_logits(batch, at, pos == n - 1); }
        if (llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, batch)) return 6;
    }
    for (int k = 0; k < 200; k++) {
        llama_token t = llama_sampler_sample(chain, ctx, -1);
        if (llama_vocab_is_eog(vocab, t)) break;
        char piece[128]; int m = llama_token_to_piece(vocab, t, piece, sizeof piece, 0, false); fwrite(piece, 1, m > 0 ? m : 0, stdout);
        llama_batch_ext_clear(batch); int at = llama_batch_ext_add_token(batch, 0, t); llama_pos q = pos++; llama_batch_ext_set_pos(batch, at, &q); llama_batch_ext_set_output_logits(batch, at, true);
        if (llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, batch)) return 7;
    }
    struct llama_perf_context_data d = llama_perf_context(ctx);
    fprintf(stderr, "\nprompt %d tok %.1f tok/s, answer %d tok %.1f tok/s\n", d.n_p_eval, 1e3 * d.n_p_eval / d.t_p_eval_ms, d.n_eval, 1e3 * d.n_eval / d.t_eval_ms);
    FILE * s = fopen("/proc/self/status", "r"); char line[256]; while (s && fgets(line, sizeof line, s)) if (!strncmp(line, "RssAnon", 7) || !strncmp(line, "VmHWM", 5)) fputs(line, stderr);
    llama_batch_ext_free(batch); llama_sampler_free(chain); llama_free(ctx); llama_model_free(model); return 0;
}
