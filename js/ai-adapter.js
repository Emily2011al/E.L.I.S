/* E.L.I.S. AI adapter.

   THIS FILE IS A DEMO. It does not look at the pictures and it does not use any AI model.
   It walks through the same stages the real analysis will have, so the screens and the rest of the
   app can be reviewed now. Everything it returns is labelled "simulated" in the interface.

   The contract for a real adapter (to be built when we move to the web app + a server):

     E.ai.analyze(input, onStage) -> Promise<result>

     input  = { scans: [{label, url}], goods: [{url}], bads: [{url}], object: {name, brand, modelNo, fn, category} }
     onStage(index, text) is called as each stage starts so the UI can show progress.
     result = { simulated: bool, brand, model, fn, missing: { category, component, reason }, notes: [string] }

   Camera images must be sent to a server you control (never put an API key in this page). */
(function (E) {
  E.AI_STAGES = [
    'Reading the scan images from several camera angles',
    'Loading samples of good and bad objects',
    'Identifying brand, model and intended function',
    'Comparing the broken object against the good samples',
    'Locating the missing components',
    'Estimating the original dimensions of the missing piece (needs a reference scale in the image)',
    'Choosing a pre-made CAD model as the starting point',
    'Checking whether the original can be replicated exactly or needs several portions',
  ];

  E.ai = {
    name: 'Demo adapter (simulated, no real AI)',
    async analyze(input, onStage) {
      for (let i = 0; i < E.AI_STAGES.length; i++) {
        onStage && onStage(i, E.AI_STAGES[i]);
        await sleep(380);
      }
      const o = input.object, m = E.models[o.category];
      return {
        simulated: true,
        brand: o.brand || 'Not detected (demo)',
        model: o.modelNo || 'Not detected (demo)',
        fn: o.fn || m.desc,
        missing: {
          category: o.category,
          component: m.label,
          reason: `You told the demo that this is a "${m.label}". A real adapter would infer that from the images and the good/bad samples.`,
        },
        notes: [
          input.scans.length < 4 ? 'Fewer than 4 scan angles: a real analysis would ask for more.' : `${input.scans.length} scan images received.`,
          `${input.goods.length} good and ${input.bads.length} bad reference samples received.`,
          'Dimensions are not guessed: use the Measure step with a reference object in the photo.',
        ],
      };
    },
  };
})(window.ELIS);
