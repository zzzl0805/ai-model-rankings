Component({
  properties: {
    value: { type: String, value: 'all' },
    total: { type: Number, value: 0 },
    domestic: { type: Number, value: 0 },
    dark: { type: Boolean, value: false },
    linear: { type: Boolean, value: false }
  },
  methods: {
    onTap: function (e) {
      var v = e.currentTarget.dataset.value;
      if (v === this.data.value) return;
      this.triggerEvent('change', { value: v });
    }
  }
});
