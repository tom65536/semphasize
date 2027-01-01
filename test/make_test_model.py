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
