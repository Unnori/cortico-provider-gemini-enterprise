import { describe, expect, it } from 'vitest';
import { DECLARATIONS } from '../src/catalog.ts';
import { geminiThinking, thinkingOptions } from '../src/thinking.ts';

describe('native Gemini thinking levels', () => {
  it('offers only the selected model’s declared levels and official default', () => {
    expect(thinkingOptions('gemini-3.8-flash')).toMatchObject({ levels: ['low', 'medium', 'high'], defaultLevel: 'medium' });
    expect(thinkingOptions('gemini-4-hydrogen')).toMatchObject({ levels: ['low', 'medium', 'high', 'xhigh'], defaultLevel: 'high' });
    expect(thinkingOptions('gemini-4-neon')).toMatchObject({ levels: ['low', 'medium', 'high', 'xhigh'], defaultLevel: 'high' });
    expect(thinkingOptions('gemini-4-argon')).toMatchObject({ defaultLevel: 'medium' });
    expect(thinkingOptions('gemini-4-carbon')).toMatchObject({ defaultLevel: 'medium' });
    expect(thinkingOptions('gemini-4-hydrogen-unknown')).toEqual({ levels: [] });
  });

  it('preserves the upstream default by omitting thinkingConfig when no level was selected', () => {
    for (const model of DECLARATIONS) {
      expect(geminiThinking({ model: model.id, thinking: true })).toBeUndefined();
    }
  });

  it('maps every declared explicit selection to the native uppercase enum', () => {
    for (const model of DECLARATIONS) for (const level of model.levels) {
      expect(geminiThinking({ model: model.id, thinking: true, reasoningEffort: level })).toEqual({ thinkingLevel: level.toUpperCase() });
    }
  });

  it('rejects unsupported or misspelled explicit selections before HTTP', () => {
    for (const level of ['xhigh', 'minimal', 'none', 'HIGH', '']) {
      expect(() => geminiThinking({ model: 'gemini-3.8-flash', thinking: true, reasoningEffort: level })).toThrow('未声明');
    }
  });

  it('preserves the legacy false setting as the lowest supported level', () => {
    expect(geminiThinking({ model: 'gemini-4-hydrogen', thinking: false, reasoningEffort: 'xhigh' })).toEqual({ thinkingLevel: 'LOW' });
  });

  it('does not infer thinking support for unknown model variants', () => {
    expect(geminiThinking({ model: 'gemini-4-hydrogen-unverified', thinking: true })).toBeUndefined();
    expect(() => geminiThinking({ model: 'gemini-4-hydrogen-unverified', thinking: true, reasoningEffort: 'xhigh' })).toThrow('上游默认');
    expect(() => geminiThinking({ model: 'gemini-4-hydrogen-unverified', thinking: false })).toThrow('上游默认');
  });
});
