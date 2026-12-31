import Foundation
import llama

enum EvePhoneError: Error { case load, context, tokens, tooLong, grammar, process, stopped }

struct EvePhoneAnswer {
    let text: String
    let promptTokens: Int
    let answerTokens: Int
    let seconds: Double
}

/// 「やめる」と、アプリが裏へ回った時に立てる旗。計算の途中でも読まれる。
final class EvePhoneStop: @unchecked Sendable {
    private let lock = NSLock()
    private var raised = false
    var value: Bool {
        get { lock.lock(); defer { lock.unlock() }; return raised }
        set { lock.lock(); raised = newValue; lock.unlock() }
    }
}

/// llama.cpp b12939 を、CPU だけで動かす。呼ぶ順番は toolkits/eve-phone/probe.c と同じ。
actor EvePhoneModel {
    static let contextTokens: UInt32 = 1024
    static let batchTokens = 128
    static let maxPromptTokens = 800
    static let maxAnswerTokens = 200

    nonisolated let stop = EvePhoneStop()
    private let model: OpaquePointer
    private let context: OpaquePointer
    private let vocab: OpaquePointer
    private let batch: OpaquePointer

    init(path: String, threads: Int32 = 2) throws {
        llama_backend_init()
        var modelParams = llama_model_default_params()
        modelParams.n_gpu_layers = 0            // A11 の GPU では、要る計算が動かない
        modelParams.use_extra_bufts = false     // 重みの写しを作らない（メモリを増やさない）
        modelParams.load_mode = LLAMA_LOAD_MODE_MMAP
        guard let model = llama_model_load_from_file(path, modelParams) else { throw EvePhoneError.load }
        var contextParams = llama_context_default_params()
        contextParams.n_ctx = Self.contextTokens
        contextParams.n_batch = UInt32(Self.batchTokens)
        contextParams.n_ubatch = UInt32(Self.batchTokens)
        contextParams.n_threads = threads
        contextParams.n_threads_batch = threads
        contextParams.offload_kqv = false
        contextParams.op_offload = false
        guard let context = llama_init_from_model(model, contextParams) else {
            llama_model_free(model)
            throw EvePhoneError.context
        }
        guard let vocab = llama_model_get_vocab(model), let batch = llama_batch_ext_init(context) else {
            llama_free(context); llama_model_free(model)
            throw EvePhoneError.context
        }
        self.model = model
        self.context = context
        self.vocab = vocab
        self.batch = batch
        llama_set_abort_callback(context, { data in
            guard let data else { return false }
            return Unmanaged<EvePhoneStop>.fromOpaque(data).takeUnretainedValue().value
        }, Unmanaged.passUnretained(stop).toOpaque())
    }

    deinit {
        llama_batch_ext_free(batch)
        llama_free(context)
        llama_model_free(model)
    }

    func answer(prompt: String, grammar: String) throws -> EvePhoneAnswer {
        stop.value = false
        let started = ProcessInfo.processInfo.systemUptime
        let tokens = try tokenize(prompt)
        guard tokens.count <= Self.maxPromptTokens else { throw EvePhoneError.tooLong }
        guard let chain = llama_sampler_chain_init(llama_sampler_chain_default_params()) else { throw EvePhoneError.grammar }
        defer { llama_sampler_free(chain) }
        guard let shape = llama_sampler_init_grammar(vocab, grammar, "root") else { throw EvePhoneError.grammar }
        llama_sampler_chain_add(chain, shape)
        llama_sampler_chain_add(chain, llama_sampler_init_greedy())

        // このモデルは、途中の状態を一部だけ消せない。毎回、全部消してから始める。
        llama_memory_clear(llama_get_memory(context), true)
        var position = 0
        while position < tokens.count {
            llama_batch_ext_clear(batch)
            for token in tokens[position..<min(position + Self.batchTokens, tokens.count)] {
                add(token, at: position, wantsAnswer: position == tokens.count - 1)
                position += 1
            }
            try process()
        }
        var bytes: [UInt8] = []
        var count = 0
        while count < Self.maxAnswerTokens {
            let token = llama_sampler_sample(chain, context, -1)
            if llama_vocab_is_eog(vocab, token) { break }
            bytes += piece(token)
            count += 1
            llama_batch_ext_clear(batch)
            add(token, at: position, wantsAnswer: true)
            position += 1
            try process()
        }
        return EvePhoneAnswer(text: String(decoding: bytes, as: UTF8.self), promptTokens: tokens.count,
                              answerTokens: count, seconds: ProcessInfo.processInfo.systemUptime - started)
    }

    private func process() throws {
        if stop.value { throw EvePhoneError.stopped }
        let result = llama_process(context, LLAMA_PROCESS_TYPE_DECODE, batch)
        if stop.value || result == 2 { throw EvePhoneError.stopped }
        guard result == 0 else { throw EvePhoneError.process }
    }

    private func add(_ token: llama_token, at position: Int, wantsAnswer: Bool) {
        let index = llama_batch_ext_add_token(batch, 0, token)
        var place = llama_pos(position)
        llama_batch_ext_set_pos(batch, index, &place)
        llama_batch_ext_set_output_logits(batch, index, wantsAnswer)
    }

    /// 頭に記号を足さない（false）。<|im_start|> などを 1 つの記号として読む（true）。学習の時と同じ。
    private func tokenize(_ text: String) throws -> [llama_token] {
        let length = Int32(text.utf8.count)
        var tokens = [llama_token](repeating: 0, count: Int(length) + 8)
        let count = llama_tokenize(vocab, text, length, &tokens, Int32(tokens.count), false, true)
        guard count > 0 else { throw EvePhoneError.tokens }
        return Array(tokens.prefix(Int(count)))
    }

    private func piece(_ token: llama_token) -> [UInt8] {
        var buffer = [CChar](repeating: 0, count: 128)
        let count = llama_token_to_piece(vocab, token, &buffer, Int32(buffer.count), 0, false)
        return count > 0 ? buffer.prefix(Int(count)).map { UInt8(bitPattern: $0) } : []
    }
}
