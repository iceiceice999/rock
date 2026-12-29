#include "EveBridge.h"
#include <llama/llama.h>
#include <algorithm>
#include <atomic>
#include <cstring>
#include <memory>
#include <mutex>
#include <vector>

namespace {
std::atomic<bool> stopped{false};
std::once_flag backend;
constexpr int context = 1280, limit = 640, blockSize = 32;
// Restrict decoding to plans, always leaving execution and model selection to the user.
constexpr char grammar[] = R"GBNF(root ::= "{\"agents\":[" agent ("," agent){0,5} "]}"
agent ::= "{\"role\":" str ",\"goal\":" str ",\"needs\":\"" needs "\",\"expect\":" str ",\"keyword\":" str ",\"quote\":" boolean ",\"work\":\"" work "\"}"
str ::= "\"" ([^"\\\x00-\x1F] | "\\" ["\\/bfnrt])* "\""
needs ::= "request" | "previous" | "all"
boolean ::= "false" | "true"
work ::= "design" | "search" | "code" | "write" | "chores"
)GBNF";
template<class T> auto owner(T *p, void (*release)(T *)) {
    return std::unique_ptr<T, void (*)(T *)>(p, release);
}
int run(const char *path, const char *prompt, char *out, int capacity) {
    if (!path || !prompt || !out || capacity < 2 || std::strlen(prompt) > 65536) return 2;
    std::call_once(backend, llama_backend_init);
    auto mp = llama_model_default_params();
    mp.n_gpu_layers = 0;  // Prefer CPU on low-memory iPhones.
    mp.check_tensors = false;  // Avoid faulting the entire file into memory at load.
    mp.progress_callback = [](float, void *) { return !stopped.load(); };
    auto model = owner(llama_model_load_from_file(path, mp), llama_model_free);
    char arch[64] = {};
    if (!model || llama_model_meta_val_str(model.get(), "general.architecture", arch, sizeof arch) != 6 ||
        std::strcmp(arch,"qwen35") != 0 || llama_model_n_params(model.get()) > 1100000000ULL) return 1;
    const auto *vocab = llama_model_get_vocab(model.get());
    if (!vocab) return 1;
    std::vector<llama_token> ids(context - limit);
    int n = llama_tokenize(vocab, prompt, static_cast<int>(std::strlen(prompt)), ids.data(),
                           static_cast<int>(ids.size()), false, true);
    if (n <= 0 || n > static_cast<int>(ids.size())) return 2;
    auto cp = llama_context_default_params();
    cp.n_ctx = context;
    cp.n_batch = cp.n_ubatch = blockSize;
    cp.n_seq_max = 1;
    cp.n_threads = cp.n_threads_batch = 2;
    cp.abort_callback = [](void *) { return stopped.load(); };
    auto ctx = owner(llama_init_from_model(model.get(), cp), llama_free);
    if (!ctx) return 3;
    auto batch = owner(llama_batch_ext_init(ctx.get()), llama_batch_ext_free);
    auto chain = owner(llama_sampler_chain_init(llama_sampler_chain_default_params()), llama_sampler_free);
    if (!batch || !chain) return 3;
    auto *constraint = llama_sampler_init_grammar(vocab, grammar, "root");
    if (!constraint) return 3;
    llama_sampler_chain_add(chain.get(), constraint);
    llama_sampler_chain_add(chain.get(), llama_sampler_init_greedy());
    int position = 0;
    auto decode = [&](const llama_token *tokens, int count, bool last) {
        llama_batch_ext_clear(batch.get());
        for (int i=0; i<count; ++i, ++position) {
            const int idx = llama_batch_ext_add_token(batch.get(), 0, tokens[i]);
            const llama_pos pos[] = {position,position,position,0};
            if (idx < 0 || !llama_batch_ext_set_pos(batch.get(),idx,pos) ||
                !llama_batch_ext_set_output_logits(batch.get(),idx,last && i+1 == count)) return false;
        }
        return !stopped.load() && llama_process(ctx.get(),LLAMA_PROCESS_TYPE_DECODE,batch.get()) == 0;
    };
    for (int i=0; i<n; i+=blockSize) {
        int count = std::min(blockSize, n-i);
        if (!decode(ids.data()+i,count,i+count==n)) return 3;
    }
    int used = 0;
    for (int i=0; i<limit && !stopped.load(); ++i) {
        llama_token id = llama_sampler_sample(chain.get(),ctx.get(),-1);
        if (id == LLAMA_TOKEN_NULL) return 3;
        if (llama_vocab_is_eog(vocab,id)) { out[used] = 0; return used ? 0 : 4; }
        int size = llama_token_to_piece(vocab,id,out+used,capacity-used-1,0,false);
        if (size < 0 || size >= capacity-used) return 4;
        used += size;
        if (!decode(&id,1,true)) return 3;
    }
    return 4;
}
}
void eve_cancel() { stopped.store(true); }
void eve_reset() { stopped.store(false); }
int32_t eve_plan(const char *path, const char *prompt, char *out, int32_t size) {
    try {
        auto status = run(path,prompt,out,size);
        return stopped.load() ? 5 : status;
    } catch (...) { return 3; }
}
