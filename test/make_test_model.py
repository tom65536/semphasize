"""Generates the tiny model of the end-to-end tests: `python3 test/make_test_model.py`.

Every word has a fixed vector, so that synonyms are similar by construction.
"""

import gzip
import hashlib
import json
import pathlib

import numpy
import onnx
from onnx import TensorProto, helper, numpy_helper

OUT = pathlib.Path(__file__).parent / "fixtures" / "model"
GROUPS = [["car", "cars", "automobile", "vehicle"], ["cat", "cats", "kitten", "feline"]]
# Only the static model takes a truck for a car, so that refining changes a hit.
STATIC_ONLY = {"truck": 0}

vocab = {"[PAD]": 0, "[UNK]": 1}
vectors = [[0, 0, 0, 0], [0, 0, 0.05, 0]]
for axis, group in enumerate(GROUPS):
    for word in group:
        vocab[word] = len(vocab)
        vectors.append([1.0 if i == axis else 0.0 for i in range(4)])

static_vocab = dict(vocab)
static_vectors = [list(vector) for vector in vectors]
for word, axis in STATIC_ONLY.items():
    static_vocab[word] = len(static_vocab)
    static_vectors.append([1.0 if i == axis else 0.0 for i in range(4)])

inputs = [
    helper.make_tensor_value_info(name, TensorProto.INT64, ["batch", "sequence"])
    for name in ("input_ids", "attention_mask", "token_type_ids")
]
graph = helper.make_graph(
    [helper.make_node("Gather", ["embeddings", "input_ids"], ["last_hidden_state"], axis=0)],
    "test",
    inputs,
    [helper.make_tensor_value_info("last_hidden_state", TensorProto.FLOAT, ["batch", "sequence", 4])],
    [numpy_helper.from_array(numpy.array(vectors, dtype=numpy.float32), "embeddings")],
)
model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
model.ir_version = 9
onnx.checker.check_model(model)

files = {
    "model.onnx": model.SerializeToString(),
    "tokenizer.json": json.dumps(
        {
            "version": "1.0",
            "truncation": None,
            "padding": None,
            "added_tokens": [],
            "normalizer": {"type": "Lowercase"},
            "pre_tokenizer": {"type": "Whitespace"},
            "post_processor": None,
            "decoder": None,
            "model": {
                "type": "WordPiece",
                "vocab": vocab,
                "unk_token": "[UNK]",
                "continuing_subword_prefix": "##",
                "max_input_chars_per_word": 100,
            },
        }
    ).encode(),
    "tokenizer_config.json": b"{}",
}
static_tokenizer = json.loads(files["tokenizer.json"])
static_tokenizer["model"]["vocab"] = static_vocab
static_tokenizer["model"]["unk_id"] = 1
# One scale per row, then the rows as signed bytes.
rows = numpy.array(static_vectors, dtype=numpy.float32)
scales = rows.max(axis=1) / 127
values = numpy.round(rows / numpy.where(scales == 0, 1, scales)[:, None]).astype(numpy.int8)
files["static/tokenizer.json.gz"] = gzip.compress(json.dumps(static_tokenizer).encode(), mtime=0)
files["static/embeddings.bin"] = scales.astype("<f4").tobytes() + values.tobytes()

(OUT / "static").mkdir(parents=True, exist_ok=True)
for name, data in files.items():
    (OUT / name).write_bytes(data)
    print(name, len(data), hashlib.sha256(data).hexdigest())

# A stand-in for GLiNER: it takes every "automobile" for a hit of the first category.
ENTITY, WIDTH = len(vocab), 12
words_vocab = dict(vocab)
special = [
    {"id": ENTITY + i, "content": content, "single_word": False, "lstrip": False,
     "rstrip": False, "normalized": False, "special": True}
    for i, content in enumerate(["<<ENT>>", "<<SEP>>", "</s>"])
]
tokenizer = json.loads(files["tokenizer.json"])
tokenizer["added_tokens"] = special
tokenizer["model"]["vocab"] = words_vocab


def constant(name, values, kind=numpy.int64):
    return numpy_helper.from_array(numpy.array(values, dtype=kind), name)


def node(op, inputs, output, **attributes):
    return helper.make_node(op, inputs, [output], **attributes)


category = helper.make_graph(
    [
        # The first token of every word.
        node("Greater", ["words_mask", "zero"], "starts"),
        node("Compress", ["input_ids", "starts_flat"], "first"),
        node("Reshape", ["starts", "minus"], "starts_flat"),
        # [words, width, categories]: 10 for the searched word alone, else -10.
        node("Equal", ["first", "target"], "is_target"),
        node("Cast", ["is_target"], "by_word", to=TensorProto.FLOAT),
        node("Unsqueeze", ["by_word", "last_axes"], "words3"),
        node("Equal", ["input_ids", "entity"], "is_entity"),
        node("Cast", ["is_entity"], "entities", to=TensorProto.INT64),
        node("ReduceSum", ["entities"], "labels", keepdims=0),
        node("Range", ["zero", "labels", "one"], "label_index"),
        node("Equal", ["label_index", "zero"], "first_label"),
        node("Cast", ["first_label"], "by_label", to=TensorProto.FLOAT),
        node("Mul", ["words3", "by_width"], "by_span"),
        node("Mul", ["by_span", "by_label"], "hit"),
        node("Mul", ["hit", "twenty"], "scaled"),
        node("Sub", ["scaled", "ten"], "scores"),
        node("Unsqueeze", ["scores", "zero_axis"], "logits"),
    ],
    "category",
    [
        helper.make_tensor_value_info("input_ids", TensorProto.INT64, [1, "sequence"]),
        helper.make_tensor_value_info("words_mask", TensorProto.INT64, [1, "sequence"]),
    ],
    [helper.make_tensor_value_info("logits", TensorProto.FLOAT, [1, "words", WIDTH, "labels"])],
    [
        constant("zero", 0),
        constant("one", 1),
        constant("minus", [-1]),
        constant("target", vocab["automobile"]),
        constant("entity", ENTITY),
        constant("zero_axis", [0]),
        constant("last_axes", [1, 2]),
        constant("by_width", [[1.0]] + [[0.0]] * (WIDTH - 1), numpy.float32),
        constant("twenty", 20.0, numpy.float32),
        constant("ten", 10.0, numpy.float32),
    ],
)
# Nodes must be listed after the nodes they depend on.
ordered, known = [], {"input_ids", "words_mask", *(t.name for t in category.initializer)}
pending = list(category.node)
while pending:
    ready = next(n for n in pending if all(i in known for i in n.input))
    pending.remove(ready)
    ordered.append(ready)
    known.update(ready.output)
del category.node[:]
category.node.extend(ordered)
model = helper.make_model(category, opset_imports=[helper.make_opsetid("", 17)])
model.ir_version = 9
onnx.checker.check_model(model)
for name, data in {
    "gliner.onnx": model.SerializeToString(),
    "gliner_tokenizer.json": json.dumps(tokenizer).encode(),
}.items():
    (OUT / name).write_bytes(data)
    print(name, len(data), hashlib.sha256(data).hexdigest())
