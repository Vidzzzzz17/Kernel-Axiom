package dev.substrate.localmodel.preview;
import android.app.Activity;import android.os.Bundle;import android.content.Intent;import android.widget.*;
public class AskActivity extends Activity {
 public void onCreate(Bundle b){super.onCreate(b); LinearLayout l=new LinearLayout(this); l.setOrientation(1);setContentView(l);
 TextView title=new TextView(this);title.setText("SIMULATED LOCAL MODEL FIXTURE");l.addView(title);
 TextView prompt=new TextView(this);prompt.setText(getIntent().getStringExtra("prompt"));l.addView(prompt);
 Button generate=new Button(this);generate.setText("Generate fixture answer");l.addView(generate);
 Button ret=new Button(this);ret.setText("Return fixture answer");ret.setEnabled(false);l.addView(ret);
 generate.setOnClickListener(v->ret.setEnabled(true));
 ret.setOnClickListener(v->{setResult(RESULT_OK,new Intent().putExtra("answer","SIMULATED fixture response"));finish();});
 }
}