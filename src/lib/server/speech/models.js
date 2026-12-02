// Whisper, which times the captions. Downloaded from huggingface.co into data/models the first time it is used.
export const captionModel = {
	id: 'onnx-community/whisper-base.en_timestamped',
	dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' },
	weights: 'onnx/decoder_model_merged_quantized.onnx'
};
